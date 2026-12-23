-- 069_guest_stamp_requests.sql
--
-- Stamp cards without the app, approved at the counter.
--
--   1. A customer scans the shop's QR with their phone camera and lands on
--      /s/<code>. They type a first name and ask for a stamp. That makes a
--      GUEST (no account), remembered by a secret cookie on their phone.
--   2. The request shows up on the shop's counter screen (/admin/counter)
--      with a 2-digit number. The customer's phone shows the same number, so
--      staff know who is in front of them. A request sent from home has
--      nobody standing there with that number.
--   3. Staff tap how many stamps to give, or "No purchase". Giving a freebie
--      works the same way. Either can be undone for 2 minutes.
--
-- The staff code (060) is not used here, so customers never see it. The app
-- keeps using public.collect_stamp(), which this migration does not touch.
--
-- A stamp or freebie belongs to exactly one of: a profile (app) or a guest
-- (web). All access goes through the server (service role).
-- Idempotent: safe to re-run.

CREATE TABLE IF NOT EXISTS public.stamp_guests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  -- SHA-256 of the cookie secret, so a database leak can't open anyone's card.
  token_hash   TEXT NOT NULL UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stamp_requests (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id     UUID NOT NULL REFERENCES public.stamp_cards(id) ON DELETE CASCADE,
  guest_id    UUID NOT NULL REFERENCES public.stamp_guests(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('stamp', 'redeem')),
  -- The freebie being handed over (kind = 'redeem').
  reward_id   UUID REFERENCES public.stamp_card_rewards(id) ON DELETE CASCADE,
  -- Shown on both screens so staff can match the person to the request.
  number      INTEGER NOT NULL CHECK (number BETWEEN 10 AND 99),
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'granted', 'declined', 'cancelled')),
  added       INTEGER NOT NULL DEFAULT 0,
  bonus       INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at  TIMESTAMPTZ,
  decided_by  UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  CHECK ((kind = 'redeem') = (reward_id IS NOT NULL))
);

-- One open request per person per card, whatever they tap.
CREATE UNIQUE INDEX IF NOT EXISTS stamp_requests_one_open
  ON public.stamp_requests (card_id, guest_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_stamp_requests_queue
  ON public.stamp_requests (card_id, created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_stamp_requests_guest
  ON public.stamp_requests (guest_id, card_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stamp_requests_reward     ON public.stamp_requests (reward_id);
CREATE INDEX IF NOT EXISTS idx_stamp_requests_decided_by ON public.stamp_requests (decided_by);

-- Stamps and freebies can now belong to a guest instead of a profile.
ALTER TABLE public.stamp_card_stamps
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS guest_id   UUID REFERENCES public.stamp_guests(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS request_id UUID REFERENCES public.stamp_requests(id) ON DELETE SET NULL;
ALTER TABLE public.stamp_card_rewards
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS guest_id   UUID REFERENCES public.stamp_guests(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS request_id UUID REFERENCES public.stamp_requests(id) ON DELETE SET NULL;

ALTER TABLE public.stamp_card_stamps  DROP CONSTRAINT IF EXISTS stamp_card_stamps_one_owner;
ALTER TABLE public.stamp_card_stamps  ADD  CONSTRAINT stamp_card_stamps_one_owner  CHECK (num_nonnulls(user_id, guest_id) = 1);
ALTER TABLE public.stamp_card_rewards DROP CONSTRAINT IF EXISTS stamp_card_rewards_one_owner;
ALTER TABLE public.stamp_card_rewards ADD  CONSTRAINT stamp_card_rewards_one_owner CHECK (num_nonnulls(user_id, guest_id) = 1);

CREATE INDEX IF NOT EXISTS idx_stamp_card_stamps_guest    ON public.stamp_card_stamps (guest_id, card_id);
CREATE INDEX IF NOT EXISTS idx_stamp_card_stamps_request  ON public.stamp_card_stamps (request_id);
CREATE INDEX IF NOT EXISTS idx_stamp_card_rewards_guest   ON public.stamp_card_rewards (guest_id, card_id);
CREATE INDEX IF NOT EXISTS idx_stamp_card_rewards_request ON public.stamp_card_rewards (request_id);

-- Server only: no policies on purpose.
ALTER TABLE public.stamp_guests   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stamp_requests ENABLE ROW LEVEL SECURITY;
-- New tables no longer get access by default on Supabase (since Oct 30, 2026),
-- so say who may use them: the server, and nobody else.
REVOKE ALL ON public.stamp_guests, public.stamp_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stamp_guests, public.stamp_requests TO service_role;

-- open_stamp_request --------------------------------------------------------
--
-- A guest asks for a stamp (p_reward_id NULL) or to use a freebie. Asking
-- again for the same thing returns the same open request. Asking for something
-- else closes it and opens a new one with a new id and number, so a tap on the
-- counter can only ever answer what staff saw.
--   { ok: true, id, number }
--   { ok: false, error: 'not_found' | 'inactive' | 'not_started' | 'ended'
--     | 'app_only' | 'reward_unavailable' | 'expired' | 'busy' }

CREATE OR REPLACE FUNCTION public.open_stamp_request(
  p_qr_code   TEXT,
  p_guest_id  UUID,
  p_reward_id UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_card   public.stamp_cards%ROWTYPE;
  v_reward public.stamp_card_rewards%ROWTYPE;
  v_kind   TEXT := CASE WHEN p_reward_id IS NULL THEN 'stamp' ELSE 'redeem' END;
  v_number INTEGER;
  v_old    INTEGER;
  v_id     UUID;
BEGIN
  SELECT * INTO v_card FROM public.stamp_cards WHERE qr_code_value = p_qr_code;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  IF v_kind = 'stamp' THEN
    IF v_card.status <> 'active' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'inactive');
    ELSIF v_card.starts_at IS NOT NULL AND now() < v_card.starts_at THEN
      RETURN jsonb_build_object('ok', false, 'error', 'not_started');
    ELSIF v_card.ends_at IS NOT NULL AND now() >= v_card.ends_at THEN
      RETURN jsonb_build_object('ok', false, 'error', 'ended');
    ELSIF v_card.stamp_method <> 'staff_pin' THEN
      -- Self-scan shops have nobody watching a counter screen, and the
      -- browser can't prove the customer is there. The app can.
      RETURN jsonb_build_object('ok', false, 'error', 'app_only');
    END IF;
  ELSE
    SELECT * INTO v_reward FROM public.stamp_card_rewards
     WHERE id = p_reward_id AND card_id = v_card.id AND guest_id = p_guest_id AND redeemed_at IS NULL;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'reward_unavailable');
    ELSIF v_reward.expires_at IS NOT NULL AND v_reward.expires_at <= now() THEN
      RETURN jsonb_build_object('ok', false, 'error', 'expired');
    END IF;
  END IF;

  -- One at a time per shop, so two people never get the same number.
  PERFORM pg_advisory_xact_lock(hashtextextended('stamp-queue:' || v_card.merchant_id::text, 0));

  -- Requests nobody answered in 10 minutes are over.
  UPDATE public.stamp_requests SET status = 'cancelled', decided_at = now()
   WHERE card_id = v_card.id AND status = 'pending' AND created_at < now() - interval '10 minutes';

  -- created_at stays: asking again must not hold a place in line forever.
  SELECT id, number INTO v_id, v_number FROM public.stamp_requests
   WHERE card_id = v_card.id AND guest_id = p_guest_id AND status = 'pending'
     AND kind = v_kind AND reward_id IS NOT DISTINCT FROM p_reward_id;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'id', v_id, 'number', v_number);
  END IF;
  UPDATE public.stamp_requests SET status = 'cancelled', decided_at = now()
   WHERE card_id = v_card.id AND guest_id = p_guest_id AND status = 'pending'
  RETURNING number INTO v_old;

  -- A shared photo of the QR can't bury the counter in fake requests. Known
  -- customers still get through, so fakes can't lock them out either.
  IF (SELECT count(*) FROM public.stamp_requests WHERE card_id = v_card.id AND status = 'pending') >= 20
     AND NOT EXISTS (SELECT 1 FROM public.stamp_card_stamps WHERE card_id = v_card.id AND guest_id = p_guest_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'busy');
  END IF;

  -- Unique across the whole shop: one counter screen shows all its cards.
  SELECT n INTO v_number
    FROM generate_series(10, 99) n
   WHERE n IS DISTINCT FROM v_old AND NOT EXISTS (
     SELECT 1 FROM public.stamp_requests r JOIN public.stamp_cards c ON c.id = r.card_id
      WHERE c.merchant_id = v_card.merchant_id AND r.number = n
        AND r.status = 'pending' AND r.created_at > now() - interval '10 minutes')
   ORDER BY random() LIMIT 1;
  IF v_number IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'busy');
  END IF;

  INSERT INTO public.stamp_requests (card_id, guest_id, kind, reward_id, number)
  VALUES (v_card.id, p_guest_id, v_kind, p_reward_id, v_number)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'number', v_number);
END;
$$;

-- decide_stamp_request ------------------------------------------------------
--
-- Staff answer a request from the counter screen.
--   p_action: 'grant' | 'decline' | 'undo'
--   { ok: true, stamps, required, added, bonus, freebies }
--   { ok: false, error: 'not_found' | 'already_decided' | 'timed_out'
--     | 'inactive' | 'reward_unavailable' | 'cannot_undo' }
-- Safe to repeat: when the reply to a tap is lost, the same tap again returns
-- the first result instead of an error, and never gives anything twice.

CREATE OR REPLACE FUNCTION public.decide_stamp_request(
  p_request_id  UUID,
  p_merchant_id UUID,
  p_actor_id    UUID,
  p_action      TEXT,
  p_count       INTEGER DEFAULT 1
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req      public.stamp_requests%ROWTYPE;
  v_card     public.stamp_cards%ROWTYPE;
  v_count    INTEGER := 0;
  v_bonus    INTEGER := 0;
  v_open     INTEGER;
  v_freebies INTEGER := 0;
  v_reward   UUID;
  v_number   INTEGER;
  v_attempt  INTEGER;
BEGIN
  IF p_action NOT IN ('grant', 'decline', 'undo') THEN
    RAISE EXCEPTION 'unknown action %', p_action;
  END IF;

  SELECT r.* INTO v_req
    FROM public.stamp_requests r JOIN public.stamp_cards c ON c.id = r.card_id
   WHERE r.id = p_request_id AND c.merchant_id = p_merchant_id
     FOR UPDATE OF r;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  SELECT * INTO v_card FROM public.stamp_cards WHERE id = v_req.card_id;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_card.id::text || ':' || v_req.guest_id::text, 0));

  IF p_action = 'undo' AND v_req.status = 'pending' THEN
    NULL; -- Already back in the queue.

  ELSIF v_req.decided_by = p_actor_id AND v_req.decided_at > now() - interval '2 minutes'
        AND (p_action, v_req.status) IN (('grant', 'granted'), ('decline', 'declined')) THEN
    v_count := v_req.added;
    v_bonus := v_req.bonus;
    SELECT count(*) INTO v_freebies FROM public.stamp_card_rewards WHERE request_id = v_req.id;

  ELSIF p_action = 'undo' THEN
    -- Same lock as open_stamp_request: the request goes back in the queue.
    PERFORM pg_advisory_xact_lock(hashtextextended('stamp-queue:' || p_merchant_id::text, 0));
    -- Only the newest answer for this person, only for 2 minutes, and never
    -- once a freebie it produced has been handed over.
    IF v_req.status NOT IN ('granted', 'declined')
       OR v_req.decided_at < now() - interval '2 minutes'
       OR EXISTS (SELECT 1 FROM public.stamp_requests r
                   WHERE r.card_id = v_req.card_id AND r.guest_id = v_req.guest_id
                     AND r.id <> v_req.id
                     AND r.status IN ('granted', 'declined') AND r.decided_at > v_req.decided_at)
       OR EXISTS (SELECT 1 FROM public.stamp_card_rewards w
                   WHERE w.request_id = v_req.id AND w.redeemed_at IS NOT NULL) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'cannot_undo');
    END IF;
    -- Whatever they asked for since is moot: this request takes its place.
    UPDATE public.stamp_requests SET status = 'cancelled', decided_at = now()
     WHERE card_id = v_req.card_id AND guest_id = v_req.guest_id AND status = 'pending';
    -- Keep the old number unless another customer was given it meanwhile.
    SELECT n INTO v_number
      FROM generate_series(10, 99) n
     WHERE NOT EXISTS (
       SELECT 1 FROM public.stamp_requests r JOIN public.stamp_cards c ON c.id = r.card_id
        WHERE c.merchant_id = p_merchant_id AND r.number = n
          AND r.status = 'pending' AND r.created_at > now() - interval '10 minutes')
     ORDER BY (n = v_req.number) DESC, random() LIMIT 1;
    IF v_number IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'cannot_undo');
    END IF;
    IF v_req.status = 'granted' AND v_req.kind = 'redeem' THEN
      UPDATE public.stamp_card_rewards SET redeemed_at = NULL, redeemed_by = NULL WHERE id = v_req.reward_id;
    ELSIF v_req.status = 'granted' THEN
      -- Deleting the freebie releases its stamps (ON DELETE SET NULL).
      DELETE FROM public.stamp_card_rewards WHERE request_id = v_req.id;
      DELETE FROM public.stamp_card_stamps  WHERE request_id = v_req.id;
    END IF;
    UPDATE public.stamp_requests
       SET status = 'pending', number = v_number, created_at = now(), decided_at = NULL, decided_by = NULL, added = 0, bonus = 0
     WHERE id = v_req.id;

  ELSE
    IF v_req.status <> 'pending' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'already_decided');
    ELSIF v_req.created_at < now() - interval '10 minutes' THEN
      UPDATE public.stamp_requests SET status = 'cancelled', decided_at = now() WHERE id = v_req.id;
      RETURN jsonb_build_object('ok', false, 'error', 'timed_out');
    END IF;

    IF p_action = 'grant' AND v_req.kind = 'redeem' THEN
      UPDATE public.stamp_card_rewards SET redeemed_at = now(), redeemed_by = p_actor_id
       WHERE id = v_req.reward_id AND redeemed_at IS NULL AND (expires_at IS NULL OR expires_at > now());
      IF NOT FOUND THEN
        UPDATE public.stamp_requests SET status = 'cancelled', decided_at = now() WHERE id = v_req.id;
        RETURN jsonb_build_object('ok', false, 'error', 'reward_unavailable');
      END IF;

    ELSIF p_action = 'grant' THEN
      IF v_card.status <> 'active' OR (v_card.ends_at IS NOT NULL AND now() >= v_card.ends_at) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'inactive');
      END IF;
      v_count := greatest(1, least(coalesce(p_count, 1), v_card.max_stamps_per_visit));
      IF NOT EXISTS (SELECT 1 FROM public.stamp_card_stamps
                      WHERE card_id = v_card.id AND guest_id = v_req.guest_id) THEN
        v_bonus := v_card.welcome_bonus;
      END IF;
      INSERT INTO public.stamp_card_stamps (card_id, guest_id, kind, request_id)
      SELECT v_card.id, v_req.guest_id, 'visit', v_req.id FROM generate_series(1, v_count)
      UNION ALL
      SELECT v_card.id, v_req.guest_id, 'welcome', v_req.id FROM generate_series(1, v_bonus);

      -- Every full card becomes a freebie; extra stamps carry over.
      LOOP
        SELECT count(*) INTO v_open FROM public.stamp_card_stamps
         WHERE card_id = v_card.id AND guest_id = v_req.guest_id AND reward_id IS NULL;
        EXIT WHEN v_open < v_card.stamps_required;
        v_attempt := 0;
        LOOP
          v_attempt := v_attempt + 1;
          BEGIN
            INSERT INTO public.stamp_card_rewards (card_id, guest_id, request_id, claim_code, reward_title, expires_at)
            VALUES (v_card.id, v_req.guest_id, v_req.id,
                    'TT-SC-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)), v_card.reward_title,
                    now() + make_interval(days => v_card.reward_valid_days)) -- NULL days = never expires
            RETURNING id INTO v_reward;
            EXIT;
          EXCEPTION WHEN unique_violation THEN
            IF v_attempt >= 5 THEN RAISE; END IF;
          END;
        END LOOP;
        UPDATE public.stamp_card_stamps SET reward_id = v_reward
         WHERE id IN (SELECT id FROM public.stamp_card_stamps
                       WHERE card_id = v_card.id AND guest_id = v_req.guest_id AND reward_id IS NULL
                       ORDER BY stamped_at, id LIMIT v_card.stamps_required);
        v_freebies := v_freebies + 1;
      END LOOP;
    END IF;

    UPDATE public.stamp_requests
       SET status = CASE p_action WHEN 'grant' THEN 'granted' ELSE 'declined' END,
           decided_at = now(), decided_by = p_actor_id, added = v_count, bonus = v_bonus
     WHERE id = v_req.id;
  END IF;

  SELECT count(*) INTO v_open FROM public.stamp_card_stamps
   WHERE card_id = v_card.id AND guest_id = v_req.guest_id AND reward_id IS NULL;
  RETURN jsonb_build_object('ok', true, 'stamps', v_open, 'required', v_card.stamps_required,
    'added', v_count, 'bonus', v_bonus, 'freebies', v_freebies);
END;
$$;

-- Forget old guests ---------------------------------------------------------
--
-- The cookie lasts 400 days from the last request, so after that nobody can
-- open the card again. Matches the privacy policy. pg_cron is on since 038.
CREATE INDEX IF NOT EXISTS idx_stamp_guests_last_seen ON public.stamp_guests (last_seen_at);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('forget-old-stamp-guests', '23 18 * * *',
      $job$DELETE FROM public.stamp_guests WHERE last_seen_at < now() - interval '400 days'$job$);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.open_stamp_request(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decide_stamp_request(UUID, UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_stamp_request(TEXT, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.decide_stamp_request(UUID, UUID, UUID, TEXT, INTEGER) TO service_role;
