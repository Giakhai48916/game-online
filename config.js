const XRAY_ON_SEC = 4;
const XRAY_OFF_SEC = 8;
const FLASH_RANGE = 446;
const FLASH_HALF_ANGLE = 0.70;
const BLIND_DURATION = 5;
const SEEKER_LIGHT_RANGE = 24;
const SEEKER_SPEED = 184;
const SEEKER_FINAL_SPEED = 212;
const SEEKER_BOOST_SPEED = 245;
const SEEKER_BOOST_DURATION = 5;
const SEEKER_BOOST_COOLDOWN = 25;
const MULTI_SEEKER_MIN_PLAYERS = 11;    // > 10 người (11..20 người) -> 2 Người Bắt; <= 10 người -> 1 Người Bắt
const SEEKER_INVIS_DURATION = 10;       // Kỹ năng Tàng Hình của Người Bắt: 10s
const SEEKER_INVIS_COOLDOWN = 30;       // Hồi kỹ năng Tàng Hình: 30s
const SEEKER_TRAP_MAX_COUNT = 5;        // Kỹ năng Đặt Bẫy: có sẵn 5 bẫy (không có hồi skill)
const SEEKER_TRAP_STUN_SEC = 5;         // Đạp trúng bẫy: choáng 5s
const SEEKER_TRAP_EXPOSE_SEC = 5;       // Đạp trúng bẫy: lộ vị trí 5s
const SEEKER_TRAP_TRIGGER_RADIUS = 32;  // Bán kính kích hoạt bẫy
const SEEKER_XRAY_DURATION = 7;         // Kỹ năng Nhìn Xuyên Thấu: 7s
const SEEKER_XRAY_COOLDOWN = 40;        // Hồi kỹ năng Nhìn Xuyên Thấu: 40s
const HIDER_SPEED = 160;
const JAIL_LOCK_SECONDS = 20;
const HIDER_MAX_HEARTS = 3;
const MAX_ITEMS_TOTAL = 4;
const LUCKY_FIRST_SPAWN_SEC = 30;
const LUCKY_RESPAWN_SEC = 50;
const LUCKY_SPEED_DURATION = 10;
const LUCKY_SPEED_MULT = 1.32;
const LUCKY_VISION_DURATION = 5;
const LUCKY_EXPOSED_DURATION = 7;
const LUCKY_INVIS_DURATION = 10;
const BLASTER_COOLDOWN = 25;
const BLASTER_STUN_DURATION = 5;
const BLASTER_RANGE = 1280;
const BLASTER_HIT_WIDTH = 42;
const BLASTER_CHARGE_SEC = 0.52;
const BLASTER_BEAM_SEC = 1.15;
const SHADE_SOUL_COOLDOWN = 25;
const SHADE_SOUL_STUN_DURATION = 5;
const SHADE_SOUL_RANGE = 1280;
const SHADE_SOUL_SPEED = 780;
const SHADE_SOUL_HIT_RADIUS = 56;
const WEB_SHOT_COOLDOWN = 25;
const WEB_SHOT_STUN_DURATION = 5;
const WEB_SHOT_RANGE = 1100;
const WEB_SHOT_SPEED = 900;
const WEB_SHOT_HIT_RADIUS = 44;
const WEB_PULL_COOLDOWN = 20;
const WEB_PULL_MISS_COOLDOWN = 2.5;
const WEB_PULL_RANGE = 1050;
const WEB_PULL_SPEED = 760;
const WEB_PULL_MAX_DURATION = 0.85;
const WEB_PULL_HIT_RADIUS = 46;

// Hệ thống sự kiện ngẫu nhiên (mỗi 45s sau khi sự kiện trước kết thúc)
const EVENT_INTERVAL_SEC = 45;
const EVENT_PROB_BLACKOUT = 0.35;       // 35% Cúp điện
const EVENT_PROB_SIGNAL_LOSS = 0.35;    // 35% Mất tín hiệu
const EVENT_PROB_MYSTERY_DOOR = 0.30;   // 30% Cánh cửa bí ẩn
const MYSTERY_DOOR_WAIT_SEC = 45;       // Thời gian cửa mở chờ người bước vào nếu chưa ai vào
const MYSTERY_ROOM_TIME_LIMIT = 20;     // Ở quá 20s trong phòng bí ẩn sẽ mất 1 tim & bị đá ra
const CLOAK_SKILL_DURATION = 10;        // Kỹ năng chủ động Tàng hình + Bất tử kéo dài 10s
const TOTEM_DURATION = 5;               // Totem Bất Tử bị động: 5s bất tử + tăng tốc khi bị bắt
const TOTEM_SPEED_MULT = 1.42;          // Hệ số tăng tốc trong 5s kích hoạt Totem Bất Tử
const EVENT_INTERACT_DIST = 78;         // Khoảng cách tương tác sửa máy / mở cửa

// Tọa độ không gian tách biệt của Hành Lang Phán Xét (Undertale Judgement Hall)
const MYSTERY_ORIGIN_X = 20000;
const MYSTERY_START_Y = 20000;
const MYSTERY_END_Y = 19360;            // Dài 640 game units (= 40m 3D)
const MYSTERY_HALF_W = 84;              // Nửa chiều rộng có thể đi lại (~10.5m)



const MAX_PLAYERS = 20;
const MAP_SIZE = 35;
const CENTER_TILE = 17;
const TILE_SIZE = 64;
const WORLD_SCALE = 4 / TILE_SIZE;
const PLAYER_RADIUS = 15;
const PREP_DURATION = 15;
const FINAL_MINUTE_SEC = 60;
const XRAY_CYCLE_SEC = XRAY_ON_SEC + XRAY_OFF_SEC;
const GAME_VERSION = 40;
const ROOM_PREFIX = 'br35-';

const SKINS = [
  { id: 'white',     name: 'Trắng Gốc',      hex: 0xf1f3f8, css: '#f1f3f8' },
  { id: 'silver',    name: 'Bạc Khói',       hex: 0x94a3b8, css: '#94a3b8' },
  { id: 'charcoal',  name: 'Xám Tro',        hex: 0x4b5563, css: '#4b5563' },
  { id: 'black',     name: 'Đen Huyền',      hex: 0x262933, css: '#262933' },
  { id: 'navy',      name: 'Xanh Hoàng Gia', hex: 0x1e3a8a, css: '#1e3a8a' },
  { id: 'cobalt',    name: 'Xanh Coban',     hex: 0x2563eb, css: '#2563eb' },
  { id: 'blue',      name: 'Xanh Dương',     hex: 0x3b82f6, css: '#3b82f6' },
  { id: 'sky',       name: 'Xanh Da Trời',   hex: 0x38bdf8, css: '#38bdf8' },
  { id: 'cyan',      name: 'Xanh Neon',      hex: 0x22d3ee, css: '#22d3ee' },
  { id: 'teal',      name: 'Xanh Ngọc',      hex: 0x14b8a6, css: '#14b8a6' },
  { id: 'emerald',   name: 'Xanh Lục Bảo',   hex: 0x10b981, css: '#10b981' },
  { id: 'green',     name: 'Xanh Lá',        hex: 0x22c55e, css: '#22c55e' },
  { id: 'lime',      name: 'Xanh Chanh',     hex: 0xa3e635, css: '#a3e635' },
  { id: 'yellow',    name: 'Vàng Tươi',      hex: 0xfacc15, css: '#facc15' },
  { id: 'gold',      name: 'Vàng Đồng',      hex: 0xd97706, css: '#d97706' },
  { id: 'amber',     name: 'Hổ Phách',       hex: 0xf59e0b, css: '#f59e0b' },
  { id: 'orange',    name: 'Cam Rực',        hex: 0xfb923c, css: '#fb923c' },
  { id: 'peach',     name: 'Cam Đào',        hex: 0xfdba74, css: '#fdba74' },
  { id: 'coral',     name: 'Hồng San Hô',    hex: 0xfb7185, css: '#fb7185' },
  { id: 'pink',      name: 'Hồng Đào',       hex: 0xf472b6, css: '#f472b6' },
  { id: 'magenta',   name: 'Hồng Sen',       hex: 0xec4899, css: '#ec4899' },
  { id: 'purple',    name: 'Tím Mộng',       hex: 0xa855f7, css: '#a855f7' },
  { id: 'indigo',    name: 'Tím Chàm',       hex: 0x6366f1, css: '#6366f1' },
  { id: 'brown',     name: 'Nâu Đất',        hex: 0x78350f, css: '#78350f' },
  { id: 'hutao3d',     name: 'Hutao 3D',       hex: 0x5c2b29, css: 'linear-gradient(135deg,#3b1d1a,#b91c1c,#f59e0b)', isModelSkin: true },
  { id: 'nahida3d',    name: 'Nahida 3D',      hex: 0x22c55e, css: 'linear-gradient(135deg,#064e3b,#16a34a,#bef264)', isModelSkin: true },
  { id: 'spiderman3d', name: 'Spider-Man',     hex: 0xdc2626, css: 'linear-gradient(135deg,#991b1b,#dc2626,#1d4ed8)', isModelSkin: true, isPublic: true }
];

const HATS = [
  { id: 'none',     name: 'Không đội' },
  { id: 'hutao',    name: 'Nón Hutao' },
  { id: 'furina',   name: 'Nón Furina' },
  { id: 'obito',    name: 'Mặt nạ Obito' },
  { id: 'mahoraga', name: 'Vòng Mahoraga' },
  { id: 'gojo',     name: 'Tóc Gojo' },
  { id: 'frog',     name: 'Mặt nạ cá xanh' },
  { id: 'shiba',    name: 'Mặt nạ Shiba' },
  { id: 'helmet',   name: 'Mũ Bảo Hộ' },
  { id: 'crown',    name: 'Vương Miện' }
];

// Danh sách STUN công cộng đa khu vực (đã đo live 30-38ms từ VN: AWS Singapore Twilio, Linode SG Metered, Google, Cloudflare)
const ICE_SERVERS_STANDARD = [
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

// Tùy chọn: nếu bạn có tài khoản TURN riêng (VD: Metered.ca free 20GB/tháng hoặc Cloudflare TURN),
// có thể thêm vào mảng dưới đây để P2P đi qua TURN thay vì WSS Relay khi gặp NAT đối xứng hoặc Wi-Fi chặn mDNS + NAT Hairpinning.
const CUSTOM_TURN_SERVERS = [];

// Các máy chủ tín hiệu & chuyển tiếp WSS (MQTT over WebSocket TLS) đua song song, chọn broker RTT thấp nhất
// Đã loại bỏ test.mosquitto.org:8081 (timeout/1182ms) và thêm broker.connectmq.com (ổn định, jitter thấp)
const WSS_RELAY_BROKERS = [
  'wss://broker.connectmq.com:8084/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://mqtt-dashboard.com:8884/mqtt'
];

function getActiveIceServers() {
  return CUSTOM_TURN_SERVERS.length > 0
    ? ICE_SERVERS_STANDARD.concat(CUSTOM_TURN_SERVERS)
    : ICE_SERVERS_STANDARD;
}

function createRtcConfig(forceRelay = false) {
  return {
    iceServers: getActiveIceServers(),
    iceTransportPolicy: (forceRelay && CUSTOM_TURN_SERVERS.length > 0) ? 'relay' : 'all',
    iceCandidatePoolSize: 0,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require'
  };
}

function createPeerConfig(forceRelay = false) {
  return {
    pingInterval: 5000,
    config: createRtcConfig(forceRelay)
  };
}

const PEER_CONFIG = createPeerConfig(false);
