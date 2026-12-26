(function (window, document) {
  'use strict';

  const batchInterval = 3_000;
  const pollInterval = 8_000;
  const batchLimit = 500;
  const requestLimit = 4;
  const recoveryGrace = 30_000;
  const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;
  const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
  const timestamp = (value) => typeof value === 'string' ? Date.parse(value) : NaN;

  function newUuid() {
    const crypto = window.crypto;
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }

  const cookieUidKey = 'wqf_2026_uid';

  function readCookie(name) {
    try {
      const prefix = name + '=';
      const parts = (document.cookie || '').split(';');
      for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(prefix)) return decodeURIComponent(trimmed.slice(prefix.length));
      }
    } catch {
      // Cookie access may be blocked in sandboxed frames.
    }
    return undefined;
  }

  function writeCookie(name, value) {
    try {
      document.cookie = name + '=' + encodeURIComponent(value) + '; Max-Age=31536000; Path=/; SameSite=Lax';
      return true;
    } catch {
      return false;
    }
  }

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return undefined;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function removeStorage(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // A later retry is safe because the server deduplicates batch IDs.
    }
  }

  function create({ apiBase = '', onChange = () => {} } = {}) {
    const endpoint = apiBase.trim().replace(/\/+$/, '');
    const prefix = 'year-counter-v1:' + endpoint + ':';
    const identityKey = prefix + 'device';
    const localCountsKey = prefix + 'local-counts';
    const outboxPrefix = prefix + 'batch:';
    const outbox = new Map();
    const earlyClicks = [];
    let savedLocalCounts = { wake: 0, tuck: 0 };
    try {
      const saved = JSON.parse(readStorage(localCountsKey) || readCookie('wqf_2026_clicks') || 'null');
      if (saved && Number.isSafeInteger(saved.wake) && saved.wake >= 0
        && Number.isSafeInteger(saved.tuck) && saved.tuck >= 0) {
        savedLocalCounts = { wake: saved.wake, tuck: saved.tuck };
      }
    } catch {}
    const state = {
      participants: null,
      wakeParticipants: null,
      wake: null,
      tuck: null,
      asOf: null,
      clicksAsOf: null,
      version: null,
      localWake: savedLocalCounts.wake,
      localTuck: savedLocalCounts.tuck,
      pending: 0,
      connection: endpoint ? 'connecting' : 'local',
    };
    let active = false;
    let deviceId;
    let startingIdentity = false;
    let knownParticipant = false;
    let knownWake = false;
    let draft;
    let sendTimer;
    let pollTimer;
    let polling = false;
    let pollFailures = 0;
    let inFlight = 0;
    let requestNumber = 0;
    let statusRequest = 0;

    function publish() {
      state.pending = earlyClicks.length;
      for (const { wake, tuck } of outbox.values()) state.pending += wake + tuck;
      const copy = { ...state };
      onChange(copy);
      return copy;
    }

    function reportConnection(connected, request) {
      if (request < statusRequest) return;
      statusRequest = request;
      state.connection = connected ? 'online' : 'offline';
    }

    function participantData(data) {
      return isCount(data.version) && isCount(data.participants)
        && isCount(data.wakeParticipants) && data.wakeParticipants <= data.participants;
    }

    function applyParticipants(data) {
      if (state.version !== null && data.version < state.version) return;
      state.version = data.version;
      state.participants = Math.max(state.participants ?? 0, data.participants);
      state.wakeParticipants = Math.max(state.wakeParticipants ?? 0, data.wakeParticipants);
    }

    async function requestJson(path, options) {
      const response = await window.fetch(endpoint + path, {
        ...options,
        signal: window.AbortSignal?.timeout?.(10_000),
      });
      if (!response.ok) throw new Error('Counter request failed');
      return response.json();
    }

    function schedulePoll() {
      window.clearTimeout(pollTimer);
      if (active && !document.hidden) {
        pollTimer = window.setTimeout(poll, pollInterval * 2 ** Math.min(pollFailures, 2));
      }
    }

    async function poll() {
      if (!active || document.hidden || polling) return;
      window.clearTimeout(pollTimer);
      polling = true;
      const request = ++requestNumber;
      try {
        const data = await requestJson('/snapshot', { cache: 'no-store' });
        if (!participantData(data) || !isCount(data.wake) || !isCount(data.tuck)
          || !Number.isFinite(timestamp(data.asOf)) || !Number.isFinite(timestamp(data.clicksAsOf))) {
          throw new Error('Invalid counter snapshot');
        }
        applyParticipants(data);
        if (!state.asOf || timestamp(data.asOf) > timestamp(state.asOf)) state.asOf = data.asOf;
        if (!state.clicksAsOf || timestamp(data.clicksAsOf) > timestamp(state.clicksAsOf)) {
          state.clicksAsOf = data.clicksAsOf;
          state.wake = Math.max(state.wake ?? 0, data.wake);
          state.tuck = Math.max(state.tuck ?? 0, data.tuck);
        }
        pollFailures = 0;
        reportConnection(true, request);
      } catch {
        pollFailures++;
        reportConnection(false, request);
      } finally {
        polling = false;
        schedulePoll();
        if (active) publish();
      }
    }

    function batchKey(batch) {
      return outboxPrefix + batch.batchId;
    }

    function persistBatch(batch) {
      const { deviceId, batchId, wake, tuck, dueAt, sealed } = batch;
      writeStorage(batchKey(batch), JSON.stringify({
        deviceId, batchId, wake, tuck, dueAt, sealed,
      }));
    }

    function readBatch(key) {
      const value = readStorage(key);
      if (!value) return value;
      try {
        const data = JSON.parse(value);
        if (data.deviceId === deviceId && uuidPattern.test(data.batchId)
          && key === batchKey(data) && isCount(data.wake) && isCount(data.tuck)
          && data.wake + data.tuck > 0 && data.wake + data.tuck <= batchLimit
          && isCount(data.dueAt) && typeof data.sealed === 'boolean') {
          return data;
        }
      } catch {
        // A blocked or corrupt storage entry cannot interrupt the scene.
      }
      return undefined;
    }

    function recoverBatches() {
      let keys = [];
      try {
        const storage = window.localStorage;
        keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
      } catch {
        // Keep this page's outbox available even without storage.
      }
      for (const key of keys) {
        if (!key?.startsWith(outboxPrefix) || outbox.has(key.slice(outboxPrefix.length))) continue;
        const batch = readBatch(key);
        if (!batch) continue;
        outbox.set(batch.batchId, {
          ...batch,
          recovered: true,
          // The original page can continue to add clicks until its draft is due.
          nextTry: batch.sealed ? Date.now() : batch.dueAt + recoveryGrace,
          failures: 0,
        });
      }
    }

    function seal(batch) {
      if (batch === draft) draft = undefined;
      batch.sealed = true;
      batch.nextTry = Date.now();
      persistBatch(batch);
    }

    async function send(batch) {
      batch.sending = true;
      inFlight++;
      const request = ++requestNumber;
      try {
        const { deviceId, batchId, wake, tuck } = batch;
        const data = await requestJson('/batches', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({ deviceId, batchId, wake, tuck }),
          keepalive: true,
        });
        if (data.accepted !== true || data.batchId !== batchId || !participantData(data)) {
          throw new Error('Invalid counter acknowledgement');
        }
        knownParticipant = true;
        writeStorage(prefix + deviceId + ':participant', '1');
        if (wake > 0) {
          knownWake = true;
          writeStorage(prefix + deviceId + ':wake', '1');
        }
        outbox.delete(batchId);
        removeStorage(batchKey(batch));
        applyParticipants(data);
        reportConnection(true, request);
      } catch {
        batch.failures++;
        batch.nextTry = Date.now() + Math.min(2_000 * 2 ** (batch.failures - 1), batchInterval);
        reportConnection(false, request);
      } finally {
        batch.sending = false;
        inFlight--;
        if (active) {
          drain();
          publish();
        }
      }
    }

    function drain(force = false) {
      window.clearTimeout(sendTimer);
      if ((!active || document.hidden) && !force) return;

      const now = Date.now();
      const ready = [];
      let next = Infinity;
      for (const batch of outbox.values()) {
        if (batch.sending) continue;
        if (batch.nextTry > now) {
          next = Math.min(next, batch.nextTry);
          continue;
        }
        // Another page may have finished a recovered batch before this page began sending.
        if (batch.recovered) {
          const saved = readBatch(batchKey(batch));
          if (saved === null) {
            outbox.delete(batch.batchId);
            continue;
          }
          if (saved) Object.assign(batch, saved);
        }
        ready.push(batch);
      }
      // Keep a request slot open for a first interaction while older batches are draining.
      ready.sort((a, b) => Number(!!b.registration) - Number(!!a.registration));
      for (const batch of ready) {
        const available = batch.registration ? requestLimit : requestLimit - 1;
        if (inFlight >= available) break;
        if (!batch.sealed) seal(batch);
        void send(batch);
      }
      if (active && !document.hidden && Number.isFinite(next)) {
        sendTimer = window.setTimeout(drain, Math.max(0, next - now));
      }
    }

    function queueClick(kind) {
      const wake = kind === 'wake';
      const alreadyQueued = [...outbox.values()].some((batch) => !wake || batch.wake > 0);
      const kindKey = wake ? ':wake' : ':participant';
      const acknowledged = (wake ? knownWake : knownParticipant)
        || readStorage(prefix + deviceId + kindKey) === '1';
      const registration = !acknowledged && !alreadyQueued;
      const now = Date.now();
      if (draft && draft.dueAt <= now) seal(draft);
      let batch = draft;
      if (registration || !batch) {
        batch = {
          batchId: newUuid(),
          deviceId,
          wake: 0,
          tuck: 0,
          dueAt: now + batchInterval,
          nextTry: now + batchInterval,
          registration,
          failures: 0,
          sealed: false,
        };
        outbox.set(batch.batchId, batch);
        if (!registration) draft = batch;
      }
      batch[kind]++;
      if (registration || batch.wake + batch.tuck >= batchLimit) seal(batch);
      else persistBatch(batch);
      drain();
    }

    function loadIdentity() {
      function storedOrNewIdentity() {
        const fromStorage = readStorage(identityKey);
        const fromCookie = readCookie(cookieUidKey);
        const existing = uuidPattern.test(fromStorage)
          ? fromStorage
          : (uuidPattern.test(fromCookie) ? fromCookie : null);
        if (existing) {
          if (fromStorage !== existing) writeStorage(identityKey, existing);
          if (fromCookie !== existing) writeCookie(cookieUidKey, existing);
          return existing;
        }
        const generated = newUuid();
        writeStorage(identityKey, generated);
        writeCookie(cookieUidKey, generated);
        return readStorage(identityKey) || readCookie(cookieUidKey) || generated;
      }

      function finish(id) {
        deviceId = id;
        startingIdentity = false;
        recoverBatches();
        for (const kind of earlyClicks.splice(0)) queueClick(kind);
        if (active) {
          drain();
          publish();
        }
      }

      startingIdentity = true;
      try {
        const locks = window.navigator?.locks;
        if (locks) {
          void locks.request(identityKey, storedOrNewIdentity)
            .catch(storedOrNewIdentity)
            .then(finish)
            .catch(() => {
              startingIdentity = false;
              earlyClicks.length = 0;
              if (active) publish();
            });
        } else {
          finish(storedOrNewIdentity());
        }
      } catch {
        startingIdentity = false;
        earlyClicks.length = 0;
      }
    }

    function flush() {
      if (draft) seal(draft);
      drain(true);
    }

    function resume() {
      if (deviceId) recoverBatches();
      drain();
      void poll();
      publish();
    }

    function visibilityChanged() {
      if (document.hidden) {
        window.clearTimeout(pollTimer);
        flush();
      } else {
        resume();
      }
    }

    function start() {
      if (active) return;
      active = true;
      if (endpoint) {
        document.addEventListener('visibilitychange', visibilityChanged);
        window.addEventListener('pagehide', flush);
        window.addEventListener('online', resume);
        if (!deviceId && !startingIdentity) loadIdentity();
        resume();
      } else {
        publish();
      }
    }

    function stop() {
      if (!active) return;
      if (endpoint) {
        document.removeEventListener('visibilitychange', visibilityChanged);
        window.removeEventListener('pagehide', flush);
        window.removeEventListener('online', resume);
        window.clearTimeout(pollTimer);
        window.clearTimeout(sendTimer);
      }
      active = false;
      if (endpoint) flush();
    }

    function record(kind) {
      if (kind !== 'wake' && kind !== 'tuck') return { ...state };
      if (kind === 'wake') state.localWake++;
      else state.localTuck++;
      const localCounts = JSON.stringify({ wake: state.localWake, tuck: state.localTuck });
      writeStorage(localCountsKey, localCounts);
      writeCookie('wqf_2026_clicks', localCounts);
      if (active && endpoint) {
        if (deviceId) queueClick(kind);
        else if (startingIdentity) earlyClicks.push(kind);
      }
      return publish();
    }

    return { start, stop, record };
  }

  window.YearCounter = { create };
})(window, document);
