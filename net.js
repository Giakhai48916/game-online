// ============================================================================
// net.js — Hybrid Multiplayer Transport Engine for THE BACKROOMS 3D
// 1. Multi-broker MQTT-over-WSS signaling & instant relay (zero NAT/mDNS failures)
// 2. Automatic background upgrade to Dual-Channel WebRTC P2P (reliable + unreliable UDP-like)
// 3. Seamless fallback to WSS Relay if P2P is blocked or drops mid-match
// 4. Emergency PeerJS port-443 fallback if non-443 WSS ports are blocked by firewall
// ============================================================================

(function (global) {
  'use strict';

  const textEnc = new TextEncoder();
  const textDec = new TextDecoder();

  function randId(prefix) {
    const a = Math.random().toString(36).slice(2, 8);
    const b = (Date.now() & 0xfffff).toString(36);
    return (prefix || 'p') + a + b;
  }

  // --------------------------------------------------------------------------
  // Compact wire codec for high-frequency gameState packets (~65% smaller)
  // --------------------------------------------------------------------------
  function packPacket(pkt) {
    if (!pkt || pkt.type !== 'gameState') return pkt;
    const out = {
      _gs: 1,
      ph: pkt.phase,
      tm: pkt.timer,
      pl: (pkt.players || []).map(p => {
        const c = {
          i: p.id, n: p.name, sk: p.skin, ht: p.hat,
          x: p.x, y: p.y, yw: p.yaw, tp: p.tpSeq,
          rl: p.role === 'seeker' ? 1 : 0,
          st: p.status === 'alive' ? 0 : (p.status === 'jailed' ? 1 : (p.status === 'seeking' ? 2 : 3)),
          hr: p.hearts
        };
        if (p.secretChar) c.sc = p.secretChar;
        if (p.sansActive) c.sa = 1;
        if (p.knightActive) c.ka = 1;
        if (p.lockTimer) c.lk = p.lockTimer;
        if (p.blindTimer) c.bl = p.blindTimer;
        if (p.stunTimer) { c.sn = p.stunTimer; if (p.stunSource && p.stunSource !== 'sans') c.ss = p.stunSource; }
        if (p.blasterCd) c.bc = p.blasterCd;
        if (p.shadeCd) c.shc = p.shadeCd;
        if (p.boostTimer) c.bt = p.boostTimer;
        if (p.boostCd) c.bcd = p.boostCd;
        if (p.luckySpeed) c.ls = p.luckySpeed;
        if (p.luckyVision) c.lv = p.luckyVision;
        if (p.luckyExposed) c.le = p.luckyExposed;
        if (p.luckyInvis) c.li = p.luckyInvis;
        if (p.hasItem) c.hi = 1;
        if (p.grace) c.gr = 1;
        if (p.moving) c.mv = 1;
        if (p.inMysteryRoom) c.mr = 1;
        if (p.hasCloakSkill) c.hc = 1;
        if (p.cloakTimer) c.ct = p.cloakTimer;
        if (p.seekerSkill && p.seekerSkill !== 'boost') c.ssk = p.seekerSkill;
        if (p.seekerInvis) c.si = p.seekerInvis;
        if (p.seekerInvisCd) c.sic = p.seekerInvisCd;
        if (p.seekerXray) c.sx = p.seekerXray;
        if (p.seekerXrayCd) c.sxc = p.seekerXrayCd;
        if (p.role === 'seeker' && typeof p.trapCount === 'number') c.tc = p.trapCount;
        if (p.trapExposed) c.te = p.trapExposed;
        return c;
      })
    };
    if (pkt.isFinalMinute) out.fm = 1;
    if (pkt.xrayActive) out.xa = 1;
    if (pkt.xrayCountdown) out.xc = pkt.xrayCountdown;
    if (pkt.items && pkt.items.length) out.it = pkt.items;
    if (pkt.luckyBlock) out.lb = pkt.luckyBlock;
    if (pkt.activeEvent) out.ev = pkt.activeEvent;
    if (pkt.traps && pkt.traps.length) out.tr = pkt.traps;
    if (typeof pkt._s === 'number') out._s = pkt._s;
    return out;
  }

  function unpackPacket(raw) {
    if (!raw || raw._gs !== 1) return raw;
    const statusMap = ['alive', 'jailed', 'seeking', 'eliminated'];
    return {
      type: 'gameState',
      _s: raw._s,
      phase: raw.ph,
      timer: raw.tm,
      isFinalMinute: !!raw.fm,
      xrayActive: !!raw.xa,
      xrayCountdown: raw.xc || 0,
      items: raw.it || [],
      luckyBlock: raw.lb || null,
      activeEvent: raw.ev || null,
      traps: raw.tr || [],
      players: (raw.pl || []).map(c => ({
        id: c.i,
        name: c.n,
        skin: c.sk,
        hat: c.ht,
        sansActive: !!c.sa,
        knightActive: !!c.ka,
        secretChar: c.sc || null,
        x: c.x,
        y: c.y,
        yaw: c.yw,
        tpSeq: c.tp,
        role: c.rl === 1 ? 'seeker' : 'hider',
        status: statusMap[c.st] || 'alive',
        hearts: c.hr,
        lockTimer: c.lk || 0,
        blindTimer: c.bl || 0,
        stunTimer: c.sn || 0,
        stunSource: c.ss || 'sans',
        blasterCd: c.bc || 0,
        shadeCd: c.shc || 0,
        boostTimer: c.bt || 0,
        boostCd: c.bcd || 0,
        luckySpeed: c.ls || 0,
        luckyVision: c.lv || 0,
        luckyExposed: c.le || 0,
        luckyInvis: c.li || 0,
        hasItem: !!c.hi,
        grace: !!c.gr,
        moving: !!c.mv,
        inMysteryRoom: !!c.mr,
        hasCloakSkill: !!c.hc,
        cloakTimer: c.ct || 0,
        seekerSkill: c.ssk || 'boost',
        seekerInvis: c.si || 0,
        seekerInvisCd: c.sic || 0,
        seekerXray: c.sx || 0,
        seekerXrayCd: c.sxc || 0,
        trapCount: typeof c.tc === 'number' ? c.tc : 5,
        trapExposed: c.te || 0
      }))
    };
  }

  // --------------------------------------------------------------------------
  // Minimal, RFC-compliant MQTT 3.1.1 over WebSocket (WSS) client
  // --------------------------------------------------------------------------
  function encodeVarInt(num) {
    const out = [];
    let x = num;
    do {
      let b = x & 0x7f;
      x >>>= 7;
      if (x > 0) b |= 0x80;
      out.push(b);
    } while (x > 0);
    return out;
  }

  function encodeUtf8WithLen(str) {
    const bytes = textEnc.encode(str);
    const out = new Uint8Array(2 + bytes.length);
    out[0] = (bytes.length >> 8) & 0xff;
    out[1] = bytes.length & 0xff;
    out.set(bytes, 2);
    return out;
  }

  class MiniMqttClient {
    constructor(url, handlers) {
      this.url = url;
      this.handlers = handlers || {};
      this.ws = null;
      this.connected = false;
      this.closed = false;
      this.topics = new Set();
      this.rxBuf = new Uint8Array(0);
      this.pktId = 1;
      this.pingTimer = null;
      this.pongTimer = null;
      this.reconnectTimer = null;
      this.reconnectDelay = 700;
      this.lastRxMs = 0;
      this.connect();
    }

    connect() {
      if (this.closed) return;
      this._clearTimers();
      if (this.ws) {
        try {
          this.ws.onopen = this.ws.onmessage = this.ws.onerror = this.ws.onclose = null;
          this.ws.close();
        } catch (e) {}
        this.ws = null;
      }
      this.connected = false;
      this.rxBuf = new Uint8Array(0);

      let ws;
      try {
        ws = new WebSocket(this.url, ['mqtt']);
        ws.binaryType = 'arraybuffer';
      } catch (e) {
        this._scheduleReconnect();
        return;
      }
      this.ws = ws;

      const openWatch = setTimeout(() => {
        if (this.ws === ws && !this.connected && !this.closed) {
          try { ws.close(); } catch (e) {}
        }
      }, 6500);

      ws.onopen = () => {
        if (this.closed || this.ws !== ws) return;
        this.lastRxMs = Date.now();
        this._sendConnect();
      };

      ws.onmessage = (ev) => {
        if (this.closed || this.ws !== ws) return;
        this.lastRxMs = Date.now();
        if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null; }
        const data = ev.data;
        if (data instanceof ArrayBuffer) {
          this._onBytes(new Uint8Array(data), openWatch);
        } else if (data instanceof Blob) {
          data.arrayBuffer().then(ab => {
            if (!this.closed && this.ws === ws) this._onBytes(new Uint8Array(ab), openWatch);
          }).catch(() => {});
        }
      };

      ws.onerror = () => {
        // onclose will follow and trigger reconnect
      };

      ws.onclose = () => {
        clearTimeout(openWatch);
        const wasConnected = this.connected;
        this.connected = false;
        this._clearTimers();
        if (this.ws === ws) this.ws = null;
        if (!this.closed) {
          if (wasConnected && this.handlers.onDisconnect) this.handlers.onDisconnect(this);
          this._scheduleReconnect();
        }
      };
    }

    _clearTimers() {
      if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
      if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null; }
      if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    }

    _scheduleReconnect() {
      if (this.closed || this.reconnectTimer) return;
      const delay = this.reconnectDelay;
      this.reconnectDelay = Math.min(5000, Math.round(this.reconnectDelay * 1.6));
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        this.connect();
      }, delay);
    }

    wake() {
      if (this.closed) return;
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
        this.reconnectDelay = 400;
        if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
        this.connect();
        return;
      }
      if (this.connected && this.ws.readyState === WebSocket.OPEN) {
        this._sendPing(2600);
      }
    }

    _sendRaw(bytes) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      try {
        this.ws.send(bytes);
        return true;
      } catch (e) {
        return false;
      }
    }

    _sendConnect() {
      const cid = ('br' + Math.random().toString(36).slice(2, 10) + (Date.now() & 0xfff).toString(36)).slice(0, 22);
      const cidField = encodeUtf8WithLen(cid);
      const varHeader = new Uint8Array([
        0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
        0x04,       // Protocol level 4 (MQTT 3.1.1)
        0x02,       // Clean session
        0x00, 0x19  // Keep alive = 25s
      ]);
      const remLen = varHeader.length + cidField.length;
      const rlBytes = encodeVarInt(remLen);
      const pkt = new Uint8Array(1 + rlBytes.length + remLen);
      pkt[0] = 0x10; // CONNECT
      pkt.set(rlBytes, 1);
      pkt.set(varHeader, 1 + rlBytes.length);
      pkt.set(cidField, 1 + rlBytes.length + varHeader.length);
      this._sendRaw(pkt);
    }

    _sendPing(pongTimeoutMs = 6000) {
      if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this._sendRaw(new Uint8Array([0xc0, 0x00]));
      if (this.pongTimer) clearTimeout(this.pongTimer);
      this.pongTimer = setTimeout(() => {
        this.pongTimer = null;
        if (this.ws && !this.closed) {
          try { this.ws.close(); } catch (e) {}
        }
      }, pongTimeoutMs);
    }

    subscribe(topic) {
      this.topics.add(topic);
      if (this.connected) this._sendSubscribe(topic);
    }

    unsubscribe(topic) {
      this.topics.delete(topic);
      if (!this.connected) return;
      const id = (this.pktId = (this.pktId % 65534) + 1);
      const tf = encodeUtf8WithLen(topic);
      const remLen = 2 + tf.length;
      const rl = encodeVarInt(remLen);
      const pkt = new Uint8Array(1 + rl.length + remLen);
      pkt[0] = 0xa2; // UNSUBSCRIBE
      pkt.set(rl, 1);
      const off = 1 + rl.length;
      pkt[off] = (id >> 8) & 0xff;
      pkt[off + 1] = id & 0xff;
      pkt.set(tf, off + 2);
      this._sendRaw(pkt);
    }

    _sendSubscribe(topic) {
      const id = (this.pktId = (this.pktId % 65534) + 1);
      const tf = encodeUtf8WithLen(topic);
      const remLen = 2 + tf.length + 1;
      const rl = encodeVarInt(remLen);
      const pkt = new Uint8Array(1 + rl.length + remLen);
      pkt[0] = 0x82; // SUBSCRIBE (QoS 1 header)
      pkt.set(rl, 1);
      const off = 1 + rl.length;
      pkt[off] = (id >> 8) & 0xff;
      pkt[off + 1] = id & 0xff;
      pkt.set(tf, off + 2);
      pkt[off + 2 + tf.length] = 0x00; // Requested QoS 0
      this._sendRaw(pkt);
    }

    publish(topic, strPayload, maxBuffered = 0) {
      if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      if (maxBuffered > 0 && this.ws.bufferedAmount > maxBuffered) return false;
      const tf = encodeUtf8WithLen(topic);
      const pb = textEnc.encode(strPayload);
      const remLen = tf.length + pb.length;
      const rl = encodeVarInt(remLen);
      const pkt = new Uint8Array(1 + rl.length + remLen);
      pkt[0] = 0x30; // PUBLISH QoS 0
      pkt.set(rl, 1);
      const off = 1 + rl.length;
      pkt.set(tf, off);
      pkt.set(pb, off + tf.length);
      return this._sendRaw(pkt);
    }

    _onBytes(chunk, openWatch) {
      if (this.rxBuf.length === 0) {
        this.rxBuf = chunk;
      } else {
        const merged = new Uint8Array(this.rxBuf.length + chunk.length);
        merged.set(this.rxBuf, 0);
        merged.set(chunk, this.rxBuf.length);
        this.rxBuf = merged;
      }

      while (this.rxBuf.length >= 2) {
        let mult = 1, remLen = 0, pos = 1, complete = false;
        while (pos < this.rxBuf.length && pos <= 4) {
          const b = this.rxBuf[pos++];
          remLen += (b & 0x7f) * mult;
          mult *= 128;
          if ((b & 0x80) === 0) { complete = true; break; }
        }
        if (!complete) break;
        const totalLen = pos + remLen;
        if (this.rxBuf.length < totalLen) break;

        const headerByte = this.rxBuf[0];
        const pktType = headerByte >> 4;
        const body = this.rxBuf.subarray(pos, totalLen);
        this.rxBuf = (totalLen === this.rxBuf.length) ? new Uint8Array(0) : this.rxBuf.slice(totalLen);

        if (pktType === 2) {
          // CONNACK
          clearTimeout(openWatch);
          if (body.length >= 2 && body[1] === 0) {
            this.connected = true;
            this.reconnectDelay = 700;
            this.topics.forEach(t => this._sendSubscribe(t));
            if (this.pingTimer) clearInterval(this.pingTimer);
            this.pingTimer = setInterval(() => {
              if (this.connected && Date.now() - this.lastRxMs >= 9500) {
                this._sendPing(6000);
              }
            }, 5000);
            if (this.handlers.onConnect) this.handlers.onConnect(this);
          } else {
            try { this.ws.close(); } catch (e) {}
          }
        } else if (pktType === 3) {
          // PUBLISH
          if (body.length < 2) continue;
          const tLen = (body[0] << 8) | body[1];
          const qos = (headerByte >> 1) & 0x03;
          let pStart = 2 + tLen;
          if (pStart > body.length) continue;
          const topic = textDec.decode(body.subarray(2, pStart));
          if (qos > 0) {
            if (pStart + 2 > body.length) continue;
            const pidHi = body[pStart], pidLo = body[pStart + 1];
            pStart += 2;
            if (qos === 1) this._sendRaw(new Uint8Array([0x40, 0x02, pidHi, pidLo]));
          }
          const payloadStr = textDec.decode(body.subarray(pStart));
          if (this.handlers.onMessage) this.handlers.onMessage(topic, payloadStr, this);
        }
        // SUBACK (9) / PINGRESP (13) already cleared pongTimer & updated lastRxMs
      }
    }

    close() {
      this.closed = true;
      this.connected = false;
      this._clearTimers();
      if (this.ws) {
        try {
          if (this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
          }
          this.ws.onopen = this.ws.onmessage = this.ws.onerror = this.ws.onclose = null;
          this.ws.close();
        } catch (e) {}
        this.ws = null;
      }
    }
  }

  // --------------------------------------------------------------------------
  // Helper: safe JSON send over RTCDataChannel
  // --------------------------------------------------------------------------
  function sendOnDc(dc, obj, maxBuf) {
    if (!dc || dc.readyState !== 'open') return false;
    if (maxBuf > 0 && dc.bufferedAmount > maxBuf) return false;
    try {
      dc.send(JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }

  function safeParse(str) {
    try { return JSON.parse(str); } catch (e) { return null; }
  }

  function topicBase(code) {
    return 'br35/r/' + code;
  }

  // Allow test hooks to simulate blocked WebRTC (e.g. iOS mDNS / Symmetric NAT)
  const BRNet = {
    forceRelayForTest: false,
    disablePeerJsFallback: false
  };

  // --------------------------------------------------------------------------
  // HOST SESSION
  // --------------------------------------------------------------------------
  BRNet.createHostRoom = function (code, callbacks) {
    const cb = callbacks || {};
    const hostSessionId = randId('hs');
    const hostPeerId = (typeof ROOM_PREFIX !== 'undefined' ? ROOM_PREFIX : 'br35-') + code;
    const base = topicBase(code);
    const topicHostIn = base + '/h';
    const topicBcast = base + '/b';

    const brokerUrls = (typeof WSS_RELAY_BROKERS !== 'undefined' && Array.isArray(WSS_RELAY_BROKERS))
      ? WSS_RELAY_BROKERS
      : ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/'];

    let destroyed = false;
    let readyFired = false;
    let stateSeq = 0;
    let relSeq = 0;
    let lastRelayBcastMs = 0;
    const guests = {}; // peerId -> guestRecord
    const rejectedGids = {}; // gid -> timestamp (prevents delayed multi-broker duplicate hello creating a ghost player)
    const brokers = [];
    let backupPeer = null;
    let backupPeerReconnectTimer = null;

    function getConnectedBrokerCount() {
      let n = 0;
      for (let i = 0; i < brokers.length; i++) if (brokers[i].connected) n++;
      return n;
    }

    function updateHostBadge() {
      if (destroyed) return;
      const bCount = getConnectedBrokerCount();
      const peerOk = !!(backupPeer && !backupPeer.destroyed && !backupPeer.disconnected);
      if (bCount > 0) {
        let p2pN = 0, relN = 0;
        for (const id in guests) {
          if (guests[id].mode === 'p2p' || guests[id].mode === 'peerjs') p2pN++;
          else relN++;
        }
        const detail = (p2pN + relN) > 0
          ? `Phòng ổn định (${p2pN} P2P · ${relN} Relay · ${bCount} máy chủ)`
          : `Phòng đang hoạt động ổn định (${bCount} máy chủ tín hiệu)`;
        cb.onStatus && cb.onStatus('online', detail);
      } else if (peerOk) {
        cb.onStatus && cb.onStatus('online', 'Phòng đang hoạt động qua cổng 443 (PeerJS)');
      } else if (readyFired) {
        cb.onStatus && cb.onStatus('reconnecting', 'Đang kết nối lại máy chủ phòng...');
      }
    }

    function fireReadyOnce() {
      if (readyFired || destroyed) return;
      readyFired = true;
      clearTimeout(bootTimeout);
      updateHostBadge();
      cb.onReady && cb.onReady({ hostId: hostPeerId, code });
    }

    const bootTimeout = setTimeout(() => {
      if (!readyFired && !destroyed) {
        session.destroy();
        cb.onFatalError && cb.onFatalError('Không kết nối được máy chủ tạo phòng — kiểm tra mạng rồi bấm Tạo Phòng lại nhé!');
      }
    }, 10000);

    function publishToGuestBroker(guest, envelope, maxBuf = 0) {
      if (destroyed || !guest) return false;
      const topic = base + '/c/' + guest.id;
      const str = JSON.stringify(envelope);
      const primary = brokers[guest.brokerIdx];
      if (primary && primary.connected) {
        return primary.publish(topic, str, maxBuf);
      }
      for (let i = 0; i < brokers.length; i++) {
        if (brokers[i].connected) {
          guest.brokerIdx = i;
          return brokers[i].publish(topic, str, maxBuf);
        }
      }
      return false;
    }

    function cleanupGuestRtc(g) {
      if (g.p2pTimer) { clearTimeout(g.p2pTimer); g.p2pTimer = null; }
      if (g.iceDropTimer) { clearTimeout(g.iceDropTimer); g.iceDropTimer = null; }
      if (g.relDc) {
        try { g.relDc.onopen = g.relDc.onmessage = g.relDc.onclose = g.relDc.onerror = null; g.relDc.close(); } catch (e) {}
        g.relDc = null;
      }
      if (g.unrelDc) {
        try { g.unrelDc.onopen = g.unrelDc.onmessage = g.unrelDc.onclose = g.unrelDc.onerror = null; g.unrelDc.close(); } catch (e) {}
        g.unrelDc = null;
      }
      if (g.pc) {
        try { g.pc.onicecandidate = g.pc.ondatachannel = g.pc.oniceconnectionstatechange = null; g.pc.close(); } catch (e) {}
        g.pc = null;
      }
      g.iceQueue = [];
      g.earlyIceQueue = [];
      g.remoteSet = false;
    }

    function removeGuest(peerId, notifyGuest = false) {
      const g = guests[peerId];
      if (!g) return;
      delete guests[peerId];
      if (notifyGuest && g.mode !== 'peerjs') {
        publishToGuestBroker(g, { hs: hostSessionId, k: 'kick' });
      }
      cleanupGuestRtc(g);
      if (g.peerConn) {
        try { g.peerConn.close(); } catch (e) {}
        g.peerConn = null;
      }
      updateHostBadge();
      cb.onGuestClose && cb.onGuestClose(peerId);
    }

    function demoteGuestToRelay(g) {
      if (!g || g.mode !== 'p2p' || !guests[g.id]) return;
      cleanupGuestRtc(g);
      g.mode = 'relay';
      g.lastSeenMs = Date.now();
      cb.onTransportChange && cb.onTransportChange(g.id, 'relay');
      updateHostBadge();
    }

    function handleGuestAppPacket(g, msg) {
      if (!g || !msg || !msg.type) return;
      g.lastSeenMs = Date.now();
      if (msg.type === 'pos' && typeof msg._s === 'number') {
        if (msg._s <= g.lastPosSeq) return;
        g.lastPosSeq = msg._s;
      }
      cb.onGuestData && cb.onGuestData(g.id, msg);
    }

    function handleGuestSignal(g, sig) {
      if (!g || !sig || BRNet.forceRelayForTest || typeof RTCPeerConnection === 'undefined') return;
      g.lastSeenMs = Date.now();

      if (sig.kind === 'offer' && sig.sdp) {
        const gen = typeof sig.gen === 'number' ? sig.gen : 0;
        const retainedEarly = [];
        if (g.earlyIceQueue && g.earlyIceQueue.length) {
          for (let ei = 0; ei < g.earlyIceQueue.length; ei++) {
            const item = g.earlyIceQueue[ei];
            if (item && item.gen === gen && item.cand) retainedEarly.push(item.cand);
          }
        }
        cleanupGuestRtc(g);
        g.p2pGen = gen;
        let pc;
        try {
          pc = new RTCPeerConnection(typeof createRtcConfig === 'function' ? createRtcConfig(false) : { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        } catch (e) {
          return;
        }
        g.pc = pc;
        g.iceQueue = retainedEarly;
        g.remoteSet = false;

        g.p2pTimer = setTimeout(() => {
          g.p2pTimer = null;
          if (guests[g.id] === g && g.mode !== 'p2p') {
            cleanupGuestRtc(g);
          }
        }, 12000);

        pc.onicecandidate = (ev) => {
          if (destroyed || guests[g.id] !== g || g.pc !== pc) return;
          if (ev.candidate && ev.candidate.candidate) {
            const cObj = ev.candidate.toJSON ? ev.candidate.toJSON() : {
              candidate: ev.candidate.candidate,
              sdpMid: ev.candidate.sdpMid,
              sdpMLineIndex: ev.candidate.sdpMLineIndex
            };
            publishToGuestBroker(g, { hs: hostSessionId, k: 'sig', p: { kind: 'ice', gen: g.p2pGen, cand: cObj } });
          }
        };

        pc.oniceconnectionstatechange = () => {
          if (destroyed || guests[g.id] !== g || g.pc !== pc) return;
          const st = pc.iceConnectionState;
          if (st === 'failed' || st === 'closed') {
            if (g.mode === 'p2p') demoteGuestToRelay(g);
            else cleanupGuestRtc(g);
          } else if (st === 'disconnected') {
            if (g.iceDropTimer) clearTimeout(g.iceDropTimer);
            g.iceDropTimer = setTimeout(() => {
              g.iceDropTimer = null;
              if (g.pc === pc && (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed')) {
                if (g.mode === 'p2p') demoteGuestToRelay(g);
                else cleanupGuestRtc(g);
              }
            }, 2500);
          } else if (st === 'connected' || st === 'completed') {
            if (g.iceDropTimer) { clearTimeout(g.iceDropTimer); g.iceDropTimer = null; }
          }
        };

        pc.ondatachannel = (ev) => {
          if (destroyed || guests[g.id] !== g || g.pc !== pc) return;
          const dc = ev.channel;
          if (dc.label === 'rel') {
            g.relDc = dc;
            dc.onmessage = (mev) => {
              if (destroyed || guests[g.id] !== g) return;
              const obj = safeParse(mev.data);
              if (!obj) return;
              if (obj._sys === 'p2p_ready') {
                if (g.p2pTimer) { clearTimeout(g.p2pTimer); g.p2pTimer = null; }
                g.mode = 'p2p';
                g.lastSeenMs = Date.now();
                sendOnDc(dc, { _sys: 'p2p_ack' }, 0);
                cb.onTransportChange && cb.onTransportChange(g.id, 'p2p');
                updateHostBadge();
                return;
              }
              if (obj._sys === 'hb') {
                g.lastSeenMs = Date.now();
                if (typeof obj.rtt === 'number') {
                  g.pingMs = Math.max(1, Math.min(1500, Math.round(obj.rtt)));
                }
                if (typeof obj.t === 'number') sendOnDc(dc, { _sys: 'hb_ack', t: obj.t }, 8192);
                return;
              }
              handleGuestAppPacket(g, obj);
            };
            dc.onclose = () => {
              if (guests[g.id] === g && g.mode === 'p2p') demoteGuestToRelay(g);
            };
          } else if (dc.label === 'unrel') {
            g.unrelDc = dc;
            dc.onmessage = (mev) => {
              if (destroyed || guests[g.id] !== g) return;
              const obj = safeParse(mev.data);
              if (obj) handleGuestAppPacket(g, obj);
            };
          }
        };

        pc.setRemoteDescription(new RTCSessionDescription(sig.sdp))
          .then(() => {
            if (destroyed || g.pc !== pc) return;
            g.remoteSet = true;
            while (g.iceQueue.length > 0) {
              const q = g.iceQueue.shift();
              pc.addIceCandidate(new RTCIceCandidate(q)).catch(() => {});
            }
            return pc.createAnswer();
          })
          .then((ans) => {
            if (!ans || destroyed || g.pc !== pc) return;
            return pc.setLocalDescription(ans);
          })
          .then(() => {
            if (destroyed || g.pc !== pc || !pc.localDescription) return;
            publishToGuestBroker(g, {
              hs: hostSessionId,
              k: 'sig',
              p: { kind: 'answer', gen: g.p2pGen, sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } }
            });
          })
          .catch(() => {
            if (g.pc === pc) cleanupGuestRtc(g);
          });
      } else if (sig.kind === 'ice' && sig.cand) {
        const candGen = typeof sig.gen === 'number' ? sig.gen : null;
        if (!g.pc) {
          if (!g.earlyIceQueue) g.earlyIceQueue = [];
          if (g.earlyIceQueue.length < 40) g.earlyIceQueue.push({ gen: candGen ?? g.p2pGen ?? 0, cand: sig.cand });
        } else if (candGen !== null && candGen !== g.p2pGen) {
          return;
        } else if (g.remoteSet) {
          g.pc.addIceCandidate(new RTCIceCandidate(sig.cand)).catch(() => {});
        } else {
          g.iceQueue.push(sig.cand);
        }
      }
    }

    function onBrokerMessage(brokerIdx, topic, payloadStr) {
      if (destroyed || topic !== topicHostIn) return;
      const env = safeParse(payloadStr);
      if (!env || !env.f || !env.k) return;
      const gid = String(env.f);

      if (env.k === 'hello') {
        const joinInfo = env.p || {};
        if (rejectedGids[gid] && (Date.now() - rejectedGids[gid] < 25000)) {
          return;
        }
        if (guests[gid]) {
          // Duplicate in-flight hello from another broker during parallel connect:
          // NEVER overwrite guests[gid].brokerIdx with a discarded broker!
          if (guests[gid].brokerIdx === brokerIdx) {
            guests[gid].lastSeenMs = Date.now();
            publishToGuestBroker(guests[gid], { hs: hostSessionId, k: 'welcome', p: { id: gid, code, hostId: hostPeerId, ver: typeof GAME_VERSION !== 'undefined' ? GAME_VERSION : 21 } });
            if (cb.onGuestResync) cb.onGuestResync(gid);
          }
          return;
        }
        const check = cb.validateJoin ? cb.validateJoin(joinInfo) : { ok: true };
        if (!check || !check.ok) {
          rejectedGids[gid] = Date.now();
          const b = brokers[brokerIdx];
          if (b && b.connected) {
            b.publish(base + '/c/' + gid, JSON.stringify({
              hs: hostSessionId, k: 'reject', p: { reason: (check && check.reason) || 'Không thể vào phòng!' }
            }));
          }
          return;
        }
        const g = {
          id: gid,
          brokerIdx,
          mode: 'relay',
          pingMs: null,
          p2pGen: 0,
          lastSeenMs: Date.now(),
          lastPosSeq: 0,
          pc: null, relDc: null, unrelDc: null,
          iceQueue: [], earlyIceQueue: [], remoteSet: false,
          p2pTimer: null, iceDropTimer: null,
          peerConn: null
        };
        guests[gid] = g;
        publishToGuestBroker(g, {
          hs: hostSessionId,
          k: 'welcome',
          p: { id: gid, code, hostId: hostPeerId, ver: typeof GAME_VERSION !== 'undefined' ? GAME_VERSION : 21 }
        });
        updateHostBadge();
        cb.onGuestJoined && cb.onGuestJoined(gid, joinInfo);
        return;
      }

      const g = guests[gid];
      if (!g) return;
      if (env.hs && env.hs !== hostSessionId) return;
      g.lastSeenMs = Date.now();
      g.brokerIdx = brokerIdx;

      if (env.k === 'hb') {
        if (typeof env.rtt === 'number') {
          g.pingMs = Math.max(1, Math.min(1500, Math.round(env.rtt)));
        }
        // Respond quietly (with timestamp echo if provided) so guest measures real ping
        const hbReply = typeof env.t === 'number' ? { hs: hostSessionId, k: 'hb', t: env.t } : { hs: hostSessionId, k: 'hb' };
        publishToGuestBroker(g, hbReply);
      } else if (env.k === 'bind') {
        // Guest confirmed its winning broker after receiving welcome
        g.brokerIdx = brokerIdx;
      } else if (env.k === 'fallback') {
        // Guest detected P2P drop -> immediately switch Host side to Relay (0ms gap)
        g.brokerIdx = brokerIdx;
        demoteGuestToRelay(g);
      } else if (env.k === 'bye') {
        removeGuest(gid, false);
      } else if (env.k === 'sig') {
        handleGuestSignal(g, env.p);
      } else if (env.k === 'd') {
        handleGuestAppPacket(g, env.p);
      }
    }

    // Start all WSS MQTT brokers in parallel
    brokerUrls.forEach((url, idx) => {
      const client = new MiniMqttClient(url, {
        onConnect: () => {
          if (destroyed) return;
          client.subscribe(topicHostIn);
          fireReadyOnce();
          updateHostBadge();
        },
        onDisconnect: () => {
          updateHostBadge();
        },
        onMessage: (topic, payload) => onBrokerMessage(idx, topic, payload)
      });
      brokers.push(client);
    });

    // Background PeerJS port-443 listener (for strict firewalls & v16 mismatch detection)
    function startBackupPeerJs() {
      if (destroyed || BRNet.disablePeerJsFallback || typeof Peer === 'undefined') return;
      try {
        backupPeer = new Peer(hostPeerId, typeof createPeerConfig === 'function' ? createPeerConfig(false) : {});
      } catch (e) {
        return;
      }
      const localP = backupPeer;
      localP.on('open', () => {
        if (destroyed || backupPeer !== localP) return;
        fireReadyOnce();
        updateHostBadge();
      });
      localP.on('disconnected', () => {
        if (destroyed || backupPeer !== localP || localP.destroyed) return;
        if (backupPeerReconnectTimer) clearTimeout(backupPeerReconnectTimer);
        backupPeerReconnectTimer = setTimeout(() => {
          backupPeerReconnectTimer = null;
          if (!destroyed && backupPeer === localP && !localP.destroyed && localP.disconnected) {
            try { localP.reconnect(); } catch (e) {}
          }
        }, 3000);
      });
      localP.on('error', () => {
        // Completely non-fatal: MQTT WSS brokers keep the room running!
        updateHostBadge();
      });
      localP.on('connection', (conn) => {
        if (destroyed) { try { conn.close(); } catch (e) {} return; }
        let accepted = false;
        conn.on('data', (msg) => {
          if (destroyed || !msg || !msg.type) return;
          if (msg.type === 'join') {
            const check = cb.validateJoin ? cb.validateJoin(msg) : { ok: true };
            if (!check || !check.ok) {
              try { conn.send({ type: 'error', message: (check && check.reason) || 'Không thể vào phòng!' }); } catch (e) {}
              setTimeout(() => { try { conn.close(); } catch (e) {} }, 400);
              return;
            }
            accepted = true;
            guests[conn.peer] = {
              id: conn.peer,
              brokerIdx: -1,
              mode: 'peerjs',
              pingMs: null,
              p2pGen: 0,
              lastSeenMs: Date.now(),
              lastPosSeq: 0,
              pc: null, relDc: null, unrelDc: null,
              iceQueue: [], earlyIceQueue: [], remoteSet: false,
              p2pTimer: null, iceDropTimer: null,
              peerConn: conn
            };
            updateHostBadge();
            cb.onGuestJoined && cb.onGuestJoined(conn.peer, msg);
            return;
          }
          const g = guests[conn.peer];
          if (g) handleGuestAppPacket(g, msg);
        });
        conn.on('close', () => {
          if (accepted && guests[conn.peer]) removeGuest(conn.peer, false);
        });
      });
    }
    startBackupPeerJs();

    // Watchdog: detect silent Relay guest disconnects & send idle heartbeats
    const watchdogTimer = setInterval(() => {
      if (destroyed) return;
      const now = Date.now();
      const relayBrokers = new Set();
      for (const gid in guests) {
        const g = guests[gid];
        if (g.mode === 'peerjs') continue;
        if (now - g.lastSeenMs > 14000) {
          removeGuest(gid, false);
        } else if (g.mode === 'relay') {
          relayBrokers.add(g.brokerIdx);
        } else if (g.mode === 'p2p' && g.relDc && g.relDc.readyState === 'open' && now - g.lastSeenMs > 4000) {
          sendOnDc(g.relDc, { _sys: 'hb' }, 8192);
        }
      }
      // Periodic host heartbeat for relay guests (keeps lobby alive even when idle)
      if (relayBrokers.size > 0) {
        const hbStr = JSON.stringify({ hs: hostSessionId, k: 'hb' });
        relayBrokers.forEach(idx => {
          const b = brokers[idx];
          if (b && b.connected) b.publish(topicBcast, hbStr, 32768);
        });
      }
    }, 3000);

    const session = {
      code,
      hostId: hostPeerId,
      broadcast(packet) {
        if (destroyed || !packet) return;
        const isUnreliable = (packet.type === 'gameState');
        const forceNow = !!(packet._urgent);
        let wirePkt = packet;
        if (isUnreliable) {
          stateSeq++;
          wirePkt = packPacket(Object.assign({ _s: stateSeq }, packet));
        } else {
          relSeq++;
          wirePkt = Object.assign({ _rid: relSeq }, packet);
        }

        // Track which MQTT brokers have >= 1 active relay guest so we publish ONCE per broker
        const relayBrokersNeeded = new Set();
        for (const gid in guests) {
          const g = guests[gid];
          if (g.mode === 'peerjs') {
            if (g.peerConn && g.peerConn.open) {
              const dc = g.peerConn.dataChannel;
              if (isUnreliable && !forceNow && dc && dc.bufferedAmount > 32768) continue;
              try { g.peerConn.send(packet); } catch (e) {}
            }
          } else if (g.mode === 'p2p') {
            let sent = false;
            if (isUnreliable && !forceNow) {
              if (g.unrelDc && g.unrelDc.readyState === 'open') {
                sent = sendOnDc(g.unrelDc, wirePkt, 12288);
              } else if (g.relDc && g.relDc.readyState === 'open') {
                sent = sendOnDc(g.relDc, wirePkt, 12288);
              }
            } else {
              sent = sendOnDc(g.relDc, wirePkt, 0);
              if (!sent) relayBrokersNeeded.add(g.brokerIdx);
            }
          } else {
            relayBrokersNeeded.add(g.brokerIdx);
          }
        }

        if (relayBrokersNeeded.size > 0) {
          const now = performance.now();
          const relayMinMs = (packet.players && packet.players.length > 8) ? 60 : 42;
          if (isUnreliable && !forceNow && now - lastRelayBcastMs < relayMinMs) return;
          if (isUnreliable) lastRelayBcastMs = now;
          const envStr = JSON.stringify({ hs: hostSessionId, k: 'd', p: wirePkt });
          const maxBuf = (isUnreliable && !forceNow) ? 6144 : 0;
          relayBrokersNeeded.forEach(idx => {
            const b = brokers[idx];
            if (b && b.connected) {
              b.publish(topicBcast, envStr, maxBuf);
            } else {
              // Fallback to any other connected broker if guest's primary broker flickered
              for (let j = 0; j < brokers.length; j++) {
                if (brokers[j].connected) {
                  brokers[j].publish(topicBcast, envStr, maxBuf);
                  break;
                }
              }
            }
          });
        }
      },

      sendTo(peerId, packet) {
        if (destroyed || !packet) return;
        const g = guests[peerId];
        if (!g) return;
        if (g.mode === 'peerjs') {
          if (g.peerConn && g.peerConn.open) {
            try { g.peerConn.send(packet); } catch (e) {}
          }
          return;
        }
        relSeq++;
        const wirePkt = Object.assign({ _rid: relSeq }, packet);
        if (g.mode === 'p2p' && sendOnDc(g.relDc, wirePkt, 0)) return;
        publishToGuestBroker(g, { hs: hostSessionId, k: 'd', p: wirePkt }, 0);
      },

      getGuestMode(peerId) {
        return guests[peerId] ? guests[peerId].mode : null;
      },

      getGuestPing(peerId) {
        return guests[peerId] ? guests[peerId].pingMs : null;
      },

      wake() {
        if (destroyed) return;
        brokers.forEach(b => b.wake());
        if (backupPeer && !backupPeer.destroyed && backupPeer.disconnected) {
          try { backupPeer.reconnect(); } catch (e) {}
        }
      },

      destroy() {
        if (destroyed) return;
        destroyed = true;
        clearTimeout(bootTimeout);
        clearInterval(watchdogTimer);
        if (backupPeerReconnectTimer) { clearTimeout(backupPeerReconnectTimer); backupPeerReconnectTimer = null; }
        // Notify relay guests immediately so they don't wait for timeout
        const closeStr = JSON.stringify({ hs: hostSessionId, k: 'roomClosed' });
        brokers.forEach(b => { if (b.connected) b.publish(topicBcast, closeStr); });
        for (const gid in guests) {
          cleanupGuestRtc(guests[gid]);
          if (guests[gid].peerConn) { try { guests[gid].peerConn.close(); } catch (e) {} }
          delete guests[gid];
        }
        setTimeout(() => brokers.forEach(b => b.close()), 60);
        if (backupPeer) { try { backupPeer.destroy(); } catch (e) {} backupPeer = null; }
      }
    };

    return session;
  };

  // --------------------------------------------------------------------------
  // GUEST SESSION
  // --------------------------------------------------------------------------
  BRNet.joinRoom = function (code, joinInfo, callbacks) {
    const cb = callbacks || {};
    const myClientId = randId('g');
    const base = topicBase(code);
    const topicHostIn = base + '/h';
    const topicMyIn = base + '/c/' + myClientId;
    const topicBcast = base + '/b';

    const brokerUrls = (typeof WSS_RELAY_BROKERS !== 'undefined' && Array.isArray(WSS_RELAY_BROKERS))
      ? WSS_RELAY_BROKERS
      : ['wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/'];

    let destroyed = false;
    let joined = false;
    let rejected = false;
    let mode = 'connecting'; // 'connecting' | 'relay' | 'p2p' | 'peerjs'
    let hostSessionId = null;
    let activeBroker = null;
    let brokers = [];
    let anyBrokerOpened = false;

    let pc = null, relDc = null, unrelDc = null;
    let iceQueue = [], remoteSet = false;
    let p2pTimer = null, iceDropTimer = null, p2pRetryTimer = null, p2pRetryCount = 0, p2pGen = 0;
    let peerJsPeer = null, peerJsConn = null, peerJsStarted = false;

    let lastHostSeenMs = Date.now();
    let lastStateSeq = 0;
    let posSeq = 0;
    let lastRelayPosMs = 0;
    let currentPingMs = null;
    let pendingBcast = [];
    const seenRelIds = new Set();
    const seenRelOrder = [];
    let reconnectingNotified = false;

    function isDupRelId(rid) {
      if (typeof rid !== 'number') return false;
      if (seenRelIds.has(rid)) return true;
      seenRelIds.add(rid);
      seenRelOrder.push(rid);
      if (seenRelOrder.length > 160) {
        seenRelIds.delete(seenRelOrder.shift());
      }
      return false;
    }

    function markHostAlive() {
      lastHostSeenMs = Date.now();
      if (reconnectingNotified) {
        reconnectingNotified = false;
        cb.onTransportChange && cb.onTransportChange(mode, mode === 'p2p' ? 'Đã kết nối trực tiếp (P2P)' : 'Đã kết nối qua máy chủ chuyển tiếp (Relay)');
      }
    }

    function deliverAppPacket(rawPkt) {
      if (destroyed || !rawPkt) return;
      markHostAlive();
      const pkt = unpackPacket(rawPkt);
      if (!pkt || !pkt.type) return;
      if (pkt.type === 'gameState') {
        if (typeof pkt._s === 'number') {
          if (pkt._s <= lastStateSeq) return;
          lastStateSeq = pkt._s;
        }
      } else if (isDupRelId(pkt._rid)) {
        return;
      }
      cb.onData && cb.onData(pkt);
    }

    function sendToHostBroker(envelope, maxBuf = 0) {
      if (destroyed || !activeBroker || !activeBroker.connected) return false;
      return activeBroker.publish(topicHostIn, JSON.stringify(envelope), maxBuf);
    }

    function cleanupRtc() {
      if (p2pTimer) { clearTimeout(p2pTimer); p2pTimer = null; }
      if (iceDropTimer) { clearTimeout(iceDropTimer); iceDropTimer = null; }
      if (relDc) {
        try { relDc.onopen = relDc.onmessage = relDc.onclose = relDc.onerror = null; relDc.close(); } catch (e) {}
        relDc = null;
      }
      if (unrelDc) {
        try { unrelDc.onopen = unrelDc.onmessage = unrelDc.onclose = unrelDc.onerror = null; unrelDc.close(); } catch (e) {}
        unrelDc = null;
      }
      if (pc) {
        try { pc.onicecandidate = pc.oniceconnectionstatechange = null; pc.close(); } catch (e) {}
        pc = null;
      }
      iceQueue = [];
      remoteSet = false;
    }

    function recordPingSample(sentTs) {
      if (typeof sentTs !== 'number') return;
      const wasNull = (currentPingMs === null);
      const rtt = Math.max(1, Math.min(2500, Math.round(Date.now() - sentTs)));
      currentPingMs = wasNull ? rtt : Math.round(currentPingMs * 0.6 + rtt * 0.4);
      cb.onPing && cb.onPing(currentPingMs, mode);
      if (wasNull && joined) {
        if (mode === 'p2p') sendOnDc(relDc, { _sys: 'hb', rtt: currentPingMs }, 8192);
        else sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'hb', rtt: currentPingMs }, 16384);
      }
    }

    function scheduleP2PRetry(customDelayMs) {
      if (destroyed || !joined || mode !== 'relay' || BRNet.forceRelayForTest || typeof RTCPeerConnection === 'undefined') return;
      if (p2pRetryCount >= 6) return;
      if (p2pRetryTimer) clearTimeout(p2pRetryTimer);
      const delay = typeof customDelayMs === 'number' ? customDelayMs : Math.min(24000, 4500 + p2pRetryCount * 3500);
      p2pRetryTimer = setTimeout(() => {
        p2pRetryTimer = null;
        if (!destroyed && joined && mode === 'relay' && !pc) {
          p2pRetryCount++;
          startP2PUpgrade();
        }
      }, delay);
    }

    function fallbackToRelay() {
      if (destroyed || !joined || mode !== 'p2p') return;
      cleanupRtc();
      mode = 'relay';
      currentPingMs = null;
      sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'fallback' });
      cb.onTransportChange && cb.onTransportChange('relay', 'Đã tự động chuyển sang máy chủ chuyển tiếp (Relay)');
      scheduleP2PRetry(5000);
    }

    function startP2PUpgrade() {
      if (destroyed || !joined || mode === 'peerjs' || BRNet.forceRelayForTest || typeof RTCPeerConnection === 'undefined') return;
      if (p2pRetryTimer) { clearTimeout(p2pRetryTimer); p2pRetryTimer = null; }
      cleanupRtc();
      try {
        pc = new RTCPeerConnection(typeof createRtcConfig === 'function' ? createRtcConfig(false) : { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
      } catch (e) {
        return;
      }
      const localPc = pc;
      const localGen = ++p2pGen;
      iceQueue = [];
      remoteSet = false;

      p2pTimer = setTimeout(() => {
        p2pTimer = null;
        if (!destroyed && mode !== 'p2p' && pc === localPc) {
          cleanupRtc();
          scheduleP2PRetry();
        }
      }, 9000);

      relDc = localPc.createDataChannel('rel', { ordered: true });
      unrelDc = localPc.createDataChannel('unrel', { ordered: false, maxRetransmits: 0 });

      relDc.onopen = () => {
        if (destroyed || pc !== localPc) return;
        sendOnDc(relDc, { _sys: 'p2p_ready' }, 0);
      };
      relDc.onmessage = (ev) => {
        if (destroyed || pc !== localPc) return;
        const obj = safeParse(ev.data);
        if (!obj) return;
        if (obj._sys === 'p2p_ack') {
          if (p2pTimer) { clearTimeout(p2pTimer); p2pTimer = null; }
          if (p2pRetryTimer) { clearTimeout(p2pRetryTimer); p2pRetryTimer = null; }
          p2pRetryCount = 0;
          mode = 'p2p';
          currentPingMs = null;
          lastHostSeenMs = Date.now();
          sendOnDc(relDc, { _sys: 'hb', t: Date.now(), rtt: currentPingMs }, 8192);
          cb.onTransportChange && cb.onTransportChange('p2p', 'Đã tối ưu kết nối trực tiếp (P2P)');
          return;
        }
        if (obj._sys === 'hb_ack') { markHostAlive(); recordPingSample(obj.t); return; }
        if (obj._sys === 'hb') { markHostAlive(); return; }
        deliverAppPacket(obj);
      };
      relDc.onclose = () => {
        if (mode === 'p2p') fallbackToRelay();
      };

      unrelDc.onmessage = (ev) => {
        if (destroyed || pc !== localPc) return;
        const obj = safeParse(ev.data);
        if (obj) deliverAppPacket(obj);
      };

      localPc.onicecandidate = (ev) => {
        if (destroyed || pc !== localPc) return;
        if (ev.candidate && ev.candidate.candidate) {
          const cObj = ev.candidate.toJSON ? ev.candidate.toJSON() : {
            candidate: ev.candidate.candidate,
            sdpMid: ev.candidate.sdpMid,
            sdpMLineIndex: ev.candidate.sdpMLineIndex
          };
          sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'sig', p: { kind: 'ice', gen: localGen, cand: cObj } });
        }
      };

      localPc.oniceconnectionstatechange = () => {
        if (destroyed || pc !== localPc) return;
        const st = localPc.iceConnectionState;
        if (st === 'failed' || st === 'closed') {
          if (mode === 'p2p') fallbackToRelay();
          else { cleanupRtc(); scheduleP2PRetry(); }
        } else if (st === 'disconnected') {
          if (iceDropTimer) clearTimeout(iceDropTimer);
          iceDropTimer = setTimeout(() => {
            iceDropTimer = null;
            if (pc === localPc && (localPc.iceConnectionState === 'disconnected' || localPc.iceConnectionState === 'failed')) {
              if (mode === 'p2p') fallbackToRelay();
              else { cleanupRtc(); scheduleP2PRetry(); }
            }
          }, 2500);
        } else if (st === 'connected' || st === 'completed') {
          if (iceDropTimer) { clearTimeout(iceDropTimer); iceDropTimer = null; }
        }
      };

      localPc.createOffer()
        .then(offer => {
          if (destroyed || pc !== localPc) return;
          return localPc.setLocalDescription(offer);
        })
        .then(() => {
          if (destroyed || pc !== localPc || !localPc.localDescription) return;
          sendToHostBroker({
            f: myClientId,
            hs: hostSessionId,
            k: 'sig',
            p: { kind: 'offer', gen: localGen, sdp: { type: localPc.localDescription.type, sdp: localPc.localDescription.sdp } }
          });
        })
        .catch(() => {
          if (pc === localPc) cleanupRtc();
        });
    }

    function sendHelloOnBroker(b) {
      if (destroyed || joined || rejected || !b || !b.connected) return;
      b.publish(topicHostIn, JSON.stringify({
        f: myClientId,
        k: 'hello',
        p: {
          name: joinInfo.name,
          skin: joinInfo.skin,
          hat: joinInfo.hat,
          version: joinInfo.version
        }
      }));
    }

    function stopPeerJsAttempt() {
      if (peerJsConn) { try { peerJsConn.close(); } catch (e) {} peerJsConn = null; }
      if (peerJsPeer) { try { peerJsPeer.destroy(); } catch (e) {} peerJsPeer = null; }
    }

    function startPeerJsFallback() {
      if (destroyed || joined || rejected || peerJsStarted || BRNet.disablePeerJsFallback || typeof Peer === 'undefined') return;
      peerJsStarted = true;
      cb.onProgress && cb.onProgress(`Đang thử kết nối phòng ${code} qua cổng 443...`);
      try {
        peerJsPeer = new Peer(typeof createPeerConfig === 'function' ? createPeerConfig(false) : {});
      } catch (e) {
        return;
      }
      const lp = peerJsPeer;
      lp.on('open', (pid) => {
        if (destroyed || joined || rejected || peerJsPeer !== lp) return;
        const targetId = (typeof ROOM_PREFIX !== 'undefined' ? ROOM_PREFIX : 'br35-') + code;
        const conn = lp.connect(targetId, { reliable: true, serialization: 'json' });
        peerJsConn = conn;
        let receivedErrorMsg = null;

        conn.on('open', () => {
          if (destroyed || joined || rejected || peerJsPeer !== lp) { try { conn.close(); } catch (e) {} return; }
          // Wait briefly to see if Host immediately rejects with an error packet (e.g. v16 version mismatch)
          conn.send({
            type: 'join',
            name: joinInfo.name,
            skin: joinInfo.skin,
            hat: joinInfo.hat,
            version: joinInfo.version
          });
        });

        conn.on('data', (msg) => {
          if (destroyed || peerJsPeer !== lp || !msg || !msg.type) return;
          if (!joined && msg.type === 'error') {
            receivedErrorMsg = msg.message;
            rejected = true;
            clearAllJoinTimers();
            brokers.forEach(b => b.close());
            stopPeerJsAttempt();
            cb.onRejected && cb.onRejected(msg.message);
            return;
          }
          if (!joined && msg.type === 'lobbyUpdate') {
            joined = true;
            mode = 'peerjs';
            clearAllJoinTimers();
            brokers.forEach(b => b.close());
            brokers = [];
            cb.onJoined && cb.onJoined(pid, 'peerjs');
          }
          deliverAppPacket(msg);
        });

        conn.on('close', () => {
          if (destroyed || rejected || receivedErrorMsg) return;
          if (joined && mode === 'peerjs') {
            destroyed = true;
            cb.onDisconnect && cb.onDisconnect('Chủ phòng đã đóng phòng hoặc mất kết nối.');
          }
        });
      });

      lp.on('error', () => {
        // Let overall joinTimeout handle final error if MQTT also fails
      });
    }

    function onBrokerMessage(b, topic, payloadStr) {
      if (destroyed) return;
      const env = safeParse(payloadStr);
      if (!env || !env.k) return;

      if (topic === topicMyIn) {
        if (env.k === 'reject' && !joined && !rejected) {
          rejected = true;
          clearAllJoinTimers();
          stopPeerJsAttempt();
          brokers.forEach(x => x.close());
          cb.onRejected && cb.onRejected((env.p && env.p.reason) || 'Không thể vào phòng!');
          return;
        }
        if (env.k === 'welcome' && !joined && !rejected) {
          joined = true;
          mode = 'relay';
          hostSessionId = env.hs;
          activeBroker = b;
          lastHostSeenMs = Date.now();
          clearAllJoinTimers();
          stopPeerJsAttempt();
          // Close unused backup brokers to save mobile battery & sockets
          brokers.forEach(x => { if (x !== b) x.close(); });
          brokers = [b];
          // Confirm our winning broker immediately to Host & measure initial Relay ping right away
          sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'bind' });
          sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'hb', t: Date.now() }, 16384);
          cb.onJoined && cb.onJoined(myClientId, 'relay');
          // Flush any broadcast packets that arrived just before welcome
          const queued = pendingBcast.slice();
          pendingBcast = [];
          queued.forEach(item => {
            if (!hostSessionId || item.hs === hostSessionId) deliverAppPacket(item.p);
          });
          // Upgrade to direct WebRTC P2P quietly in the background
          startP2PUpgrade();
          return;
        }
        if (!joined || (hostSessionId && env.hs && env.hs !== hostSessionId)) return;
        markHostAlive();

        if (env.k === 'sig' && env.p && pc) {
          if (typeof env.p.gen === 'number' && env.p.gen !== p2pGen) return;
          if (env.p.kind === 'answer' && env.p.sdp) {
            pc.setRemoteDescription(new RTCSessionDescription(env.p.sdp))
              .then(() => {
                remoteSet = true;
                while (iceQueue.length > 0) {
                  const q = iceQueue.shift();
                  pc.addIceCandidate(new RTCIceCandidate(q)).catch(() => {});
                }
              })
              .catch(() => cleanupRtc());
          } else if (env.p.kind === 'ice' && env.p.cand) {
            if (remoteSet) pc.addIceCandidate(new RTCIceCandidate(env.p.cand)).catch(() => {});
            else iceQueue.push(env.p.cand);
          }
        } else if (env.k === 'hb') {
          if (mode === 'relay' && typeof env.t === 'number') recordPingSample(env.t);
        } else if (env.k === 'd') {
          deliverAppPacket(env.p);
        } else if (env.k === 'kick') {
          destroyed = true;
          cleanupRtc();
          brokers.forEach(x => x.close());
          cb.onDisconnect && cb.onDisconnect('Chủ phòng đã đóng phòng.');
        }
        return;
      }

      if (topic === topicBcast) {
        if (!joined) {
          if (env.k === 'd' && env.p) {
            pendingBcast.push(env);
            if (pendingBcast.length > 8) pendingBcast.shift();
          }
          return;
        }
        if (hostSessionId && env.hs && env.hs !== hostSessionId) return;
        markHostAlive();
        if (env.k === 'roomClosed') {
          destroyed = true;
          cleanupRtc();
          brokers.forEach(x => x.close());
          cb.onDisconnect && cb.onDisconnect('Chủ phòng đã đóng phòng.');
        } else if (env.k === 'd') {
          deliverAppPacket(env.p);
        }
      }
    }

    cb.onProgress && cb.onProgress(`Đang kết nối tới phòng ${code}...`);

    // Connect to all WSS MQTT brokers simultaneously so the fastest responds first
    brokerUrls.forEach(url => {
      const b = new MiniMqttClient(url, {
        onConnect: () => {
          if (destroyed) return;
          anyBrokerOpened = true;
          b.subscribe(topicMyIn);
          b.subscribe(topicBcast);
          if (!joined && !rejected) {
            cb.onProgress && cb.onProgress(`Đang tìm phòng ${code}...`);
            // Small delay so SUBACK completes before Host replies on topicMyIn
            setTimeout(() => sendHelloOnBroker(b), 120);
          } else if (joined && b === activeBroker) {
            // Reconnected after mobile background switch -> ping Host immediately
            sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'hb' });
          }
        },
        onDisconnect: () => {
          if (joined && !destroyed && mode === 'relay' && b === activeBroker) {
            reconnectingNotified = true;
            cb.onTransportChange && cb.onTransportChange('reconnecting', 'Đang kết nối lại máy chủ...');
          }
        },
        onMessage: (topic, payload) => onBrokerMessage(b, topic, payload)
      });
      brokers.push(b);
    });

    // Retry hello every 1.25s while waiting (covers Host briefly away in Discord!)
    const helloRetryTimer = setInterval(() => {
      if (destroyed || joined || rejected) return;
      brokers.forEach(b => { if (b.connected) sendHelloOnBroker(b); });
    }, 1250);

    // If MQTT gets no welcome by 4.2s (port-443-only firewall OR Host still on v16), launch PeerJS fallback in parallel
    const peerFallbackTimer = setTimeout(() => {
      if (!destroyed && !joined && !rejected) {
        startPeerJsFallback();
      }
    }, 4200);

    // Overall join timeout (12s total — generous enough for Host returning from Discord + fallback)
    const joinTimeout = setTimeout(() => {
      if (destroyed || joined || rejected) return;
      session.destroy();
      const msg = anyBrokerOpened
        ? `Không tìm thấy phòng ${code}! (Kiểm tra lại mã hoặc bảo Chủ phòng quay lại màn hình game)`
        : `Không kết nối được máy chủ mạng! Kiểm tra Wi-Fi/4G rồi thử bấm Vào Phòng lại.`;
      cb.onFailed && cb.onFailed(msg);
    }, 12000);

    function clearAllJoinTimers() {
      clearInterval(helloRetryTimer);
      clearTimeout(peerFallbackTimer);
      clearTimeout(joinTimeout);
    }

    // Active heartbeat & disconnect watchdog AFTER joining
    const hbTimer = setInterval(() => {
      if (destroyed || !joined || mode === 'peerjs') return;
      const now = Date.now();
      if (mode === 'p2p') {
        sendOnDc(relDc, { _sys: 'hb', t: now, rtt: currentPingMs }, 8192);
      }
      if (activeBroker && activeBroker.connected) {
        sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'hb', t: now, rtt: currentPingMs }, 16384);
      }
      const silentMs = now - lastHostSeenMs;
      if (silentMs > 11000 && !reconnectingNotified) {
        reconnectingNotified = true;
        cb.onTransportChange && cb.onTransportChange('reconnecting', 'Chủ phòng tạm mất tín hiệu, đang chờ nối lại...');
      }
      if (silentMs > 22000) {
        session.destroy();
        cb.onDisconnect && cb.onDisconnect('Mất kết nối tới chủ phòng (Chủ phòng đã thoát hoặc mạng bị ngắt).');
      }
    }, 3000);

    const session = {
      isOpen() {
        return !destroyed && joined;
      },
      getMode() {
        return mode;
      },
      getPingMs() {
        return currentPingMs;
      },
      send(packet) {
        if (destroyed || !joined || !packet) return;
        const isPos = (packet.type === 'pos');
        const forceUrgent = !!(packet._urgent);
        if (mode === 'peerjs') {
          if (peerJsConn && peerJsConn.open) {
            const dc = peerJsConn.dataChannel;
            if (isPos && !forceUrgent && dc && dc.bufferedAmount > 16384) return;
            try { peerJsConn.send(packet); } catch (e) {}
          }
          return;
        }
        let wire = packet;
        if (isPos) {
          posSeq++;
          wire = Object.assign({ _s: posSeq }, packet);
        }
        if (mode === 'p2p') {
          if (isPos) {
            if (unrelDc && unrelDc.readyState === 'open') {
              sendOnDc(unrelDc, wire, 8192);
              return;
            }
            if (relDc && relDc.readyState === 'open') {
              sendOnDc(relDc, wire, 8192);
              return;
            }
          } else if (sendOnDc(relDc, wire, 0)) {
            return;
          }
        }
        // WSS Relay path (either mode === 'relay' or P2P dc momentarily unavailable)
        if (isPos) {
          const now = performance.now();
          if (!forceUrgent && now - lastRelayPosMs < 42) return;
          lastRelayPosMs = now;
        }
        const relayMaxBuf = isPos ? (forceUrgent ? 8192 : 4096) : 0;
        sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'd', p: wire }, relayMaxBuf);
      },
      wake() {
        if (destroyed) return;
        brokers.forEach(b => b.wake());
        if (joined && activeBroker && activeBroker.connected) {
          sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'hb', t: Date.now(), rtt: currentPingMs });
        }
        if (joined && mode === 'relay' && !pc) {
          p2pRetryCount = 0;
          scheduleP2PRetry(1500);
        }
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        clearAllJoinTimers();
        if (p2pRetryTimer) { clearTimeout(p2pRetryTimer); p2pRetryTimer = null; }
        clearInterval(hbTimer);
        if (joined && activeBroker && activeBroker.connected) {
          sendToHostBroker({ f: myClientId, hs: hostSessionId, k: 'bye' });
        }
        cleanupRtc();
        stopPeerJsAttempt();
        setTimeout(() => brokers.forEach(b => b.close()), 50);
      }
    };

    return session;
  };

  global.BRNet = BRNet;
})(window);
