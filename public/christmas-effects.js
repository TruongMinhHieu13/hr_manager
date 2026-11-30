/**
 * ============================================================================
 * CHRISTMAS EFFECTS FOR WEBSITE (Vanilla JavaScript - Zero Dependencies)
 * ============================================================================
 * - Hiệu ứng tuyết rơi màu đỏ 3D (Christmas Red + Trắng + Đỏ nhạt) bằng Canvas
 * - Ông già Noel cưỡi xe tuần lộc (SVG hoạt họa mượt mà, mũi Rudolph phát sáng)
 * - Tự động thích ứng Desktop / Tablet / Mobile, không ảnh hưởng click & scroll
 * - Tương thích: Chrome, Firefox, Safari, Edge | HTML, WordPress, Laravel, PHP
 *
 * CÁCH NHÚNG NHANH (chỉ cần 1 thẻ script trước thẻ </body>):
 *   <script src="christmas-effects.js" defer></script>
 *
 * API ĐIỀU KHIỂN NÂNG CAO (tuỳ chọn):
 *   window.ChristmasEffects.triggerSanta();       // Gọi Ông già Noel bay ngay
 *   window.ChristmasEffects.updateConfig({ ... }); // Thay đổi cấu hình trực tiếp
 *   window.ChristmasEffects.stop();               // Tạm dừng hiệu ứng
 *   window.ChristmasEffects.start();              // Tiếp tục hiệu ứng
 *   window.ChristmasEffects.destroy();            // Gỡ bỏ hoàn toàn khỏi DOM
 * ============================================================================
 */
(function (window, document) {
  'use strict';

  // Tránh khởi tạo trùng lặp nếu script vô tình bị nhúng 2 lần
  if (window.__XMAS_FX_INITIALIZED__) return;
  window.__XMAS_FX_INITIALIZED__ = true;

  /* ==========================================================================
   * 1. CẤU HÌNH TÙY CHỈNH (Chỉnh sửa trực tiếp các thông số bên dưới)
   * ========================================================================== */
  var DEFAULT_CONFIG = {
    // Bật / tắt từng hiệu ứng
    enableSnow: true,
    enableSanta: true,

    // Cấu hình tuyết rơi màu đỏ
    snowDensity: 95,       // Số lượng hạt tuyết trên desktop (khuyên dùng: 60 - 150)
    snowColors: ["#DC2626","#EF4444","#B91C1C","#FCA5A5","#FFFFFF"],             // Màu sắc hạt tuyết (đỏ rực xen kẽ trắng & đỏ nhạt)
    snowMinSize: 2.5,       // Bán kính hạt tuyết nhỏ nhất (px)
    snowMaxSize: 9.5,       // Bán kính hạt tuyết lớn nhất (px)
    snowSpeed: 1,           // Hệ số tốc độ rơi (0.4 - 2.5)
    snowWind: 0.75,             // Cường độ gió thổi sang trái / phải (0 - 2.5)

    // Cấu hình Ông già Noel & đàn tuần lộc
    santaInterval: 18,   // Thời gian chờ xuất hiện lại (giây)
    santaDuration: 13,   // Thời gian bay từ trái sang phải màn hình (giây)
    santaScale: 1,         // Tỷ lệ kích thước (0.5 - 1.5)
    santaTopMin: 10,       // Độ cao tối thiểu (% chiều cao màn hình)
    santaTopMax: 38,       // Độ cao tối đa (% chiều cao màn hình)

    // Cấu hình 3 hình ảnh trang trí góc màn hình (kiểu noel_red.js)
    enableCorners: true,             // Bật / tắt bộ 3 hình trang trí góc
    cornerTopLeft: true,             // Góc trên trái: Cành thông & quả châu
    cornerBottomLeft: true,       // Góc dưới trái: Cây thông Noel & quà
    cornerBottomRight: true,     // Góc dưới phải: Người tuyết & quà
    cornerScale: 1,                 // Tỷ lệ kích thước hình 3 góc (0.6 - 1.4)
    hideCornersOnMobile: true, // Tự ẩn trên điện thoại (< 768px)

    // Lớp hiển thị trên cùng nhưng không chặn tương tác website
    zIndex: 2147483000
  };

  // Cho phép ghi đè cấu hình trước khi tải script bằng window.CHRISTMAS_CONFIG
  var config = Object.assign({}, DEFAULT_CONFIG, window.CHRISTMAS_CONFIG || {});

  /* ==========================================================================
   * 2. TÀI NGUYÊN CSS & SVG ĐÓNG GÓI SẴN (Không cần file CSS/ảnh ngoài)
   * ========================================================================== */
  var SCOPED_CSS = `/* XmasFX — Scoped Christmas Animation Styles (Zero Conflict) */
#xmas-fx-root {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  pointer-events: none !important;
  user-select: none;
  overflow: hidden;
  z-index: 2147483000;
}

#xmas-fx-snow-canvas {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: none !important;
}

.xmas-fx-santa-track {
  position: fixed;
  left: 0;
  top: 14%;
  pointer-events: none !important;
  will-change: transform, opacity;
  z-index: 2;
  opacity: 0;
  transform: translate3d(-120%, 0, 0);
}

.xmas-fx-santa-bob {
  display: block;
  will-change: transform;
  animation: xmas-fx-bob 2.6s ease-in-out infinite;
}

.xmas-fx-santa-svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.xmas-fx-leg-front {
  transform-box: fill-box;
  transform-origin: 18% 18%;
  animation: xmas-fx-gallop-front 0.62s ease-in-out infinite alternate;
}

.xmas-fx-leg-back {
  transform-box: fill-box;
  transform-origin: 82% 16%;
  animation: xmas-fx-gallop-back 0.62s ease-in-out infinite alternate;
}

.xmas-fx-phase-1 { animation-delay: 0s; }
.xmas-fx-phase-1-alt { animation-delay: -0.14s; }
.xmas-fx-phase-2 { animation-delay: -0.22s; }
.xmas-fx-phase-2-alt { animation-delay: -0.36s; }
.xmas-fx-phase-3 { animation-delay: -0.44s; }
.xmas-fx-phase-3-alt { animation-delay: -0.58s; }

.xmas-fx-santa-wave {
  transform-box: fill-box;
  transform-origin: 80% 85%;
  animation: xmas-fx-wave 1.3s ease-in-out infinite;
}

.xmas-fx-pompom {
  animation: xmas-fx-pompom 1.1s ease-in-out infinite alternate;
}

.xmas-fx-rudolph-glow {
  transform-box: fill-box;
  transform-origin: center;
  animation: xmas-fx-glow 1.2s ease-in-out infinite alternate;
}

.xmas-fx-sparkle-1 {
  animation: xmas-fx-twinkle 1.1s ease-in-out infinite alternate;
}

.xmas-fx-sparkle-2 {
  animation: xmas-fx-twinkle 1.1s ease-in-out 0.55s infinite alternate;
}

@keyframes xmas-fx-bob {
  0%, 100% { transform: translate3d(0, 0px, 0) rotate(-1.2deg); }
  50% { transform: translate3d(0, -14px, 0) rotate(1.6deg); }
}

@keyframes xmas-fx-gallop-front {
  0% { transform: rotate(-22deg); }
  100% { transform: rotate(16deg); }
}

@keyframes xmas-fx-gallop-back {
  0% { transform: rotate(18deg); }
  100% { transform: rotate(-20deg); }
}

@keyframes xmas-fx-wave {
  0%, 100% { transform: rotate(-10deg); }
  50% { transform: rotate(16deg); }
}

@keyframes xmas-fx-pompom {
  0% { transform: translate3d(0, 0, 0); }
  100% { transform: translate3d(-2px, -3px, 0); }
}

@keyframes xmas-fx-glow {
  0% { opacity: 0.65; transform: scale(0.9); }
  100% { opacity: 1; transform: scale(1.22); }
}

@keyframes xmas-fx-twinkle {
  0% { opacity: 0.25; }
  100% { opacity: 1; }
}

/* 3 Hình ảnh trang trí góc màn hình (kiểu noel_red.js) */
.xmas-fx-corner {
  position: fixed;
  pointer-events: none !important;
  user-select: none;
  z-index: 1;
  transition: opacity 220ms ease, transform 220ms ease;
}

.xmas-fx-corner-svg {
  display: block;
  width: 100%;
  height: auto;
  overflow: visible;
}

.xmas-fx-corner-tl {
  top: 0;
  left: 0;
  transform-origin: top left;
}

.xmas-fx-corner-bl {
  bottom: 0;
  left: 0;
  transform-origin: bottom left;
}

.xmas-fx-corner-br {
  bottom: 0;
  right: 0;
  transform-origin: bottom right;
}

.xmas-fx-ornament-sway {
  animation: xmas-fx-sway 3.2s ease-in-out infinite alternate;
}

.xmas-fx-sway-1 { animation-delay: 0s; }
.xmas-fx-sway-2 { animation-delay: -1.1s; }
.xmas-fx-sway-3 { animation-delay: -2.1s; }

.xmas-fx-light-a {
  animation: xmas-fx-twinkle 1.4s ease-in-out infinite alternate;
}

.xmas-fx-light-b {
  animation: xmas-fx-twinkle 1.4s ease-in-out 0.7s infinite alternate;
}

.xmas-fx-scarf-wave {
  animation: xmas-fx-scarf 2.4s ease-in-out infinite alternate;
}

.xmas-fx-snowman-bob {
  animation: xmas-fx-gentle-bob 3.6s ease-in-out infinite;
}

@keyframes xmas-fx-sway {
  0% { transform: rotate(-4deg); }
  100% { transform: rotate(4.5deg); }
}

@keyframes xmas-fx-scarf {
  0% { transform: rotate(-3deg); }
  100% { transform: rotate(5deg); }
}

@keyframes xmas-fx-gentle-bob {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(0, -3px, 0); }
}

@media (max-width: 767px) {
  #xmas-fx-root.xmas-fx-hide-corners-mobile .xmas-fx-corner {
    display: none !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .xmas-fx-santa-bob,
  .xmas-fx-leg-front,
  .xmas-fx-leg-back,
  .xmas-fx-santa-wave,
  .xmas-fx-pompom,
  .xmas-fx-rudolph-glow,
  .xmas-fx-sparkle-1,
  .xmas-fx-sparkle-2,
  .xmas-fx-ornament-sway,
  .xmas-fx-light-a,
  .xmas-fx-light-b,
  .xmas-fx-scarf-wave,
  .xmas-fx-snowman-bob {
    animation: none !important;
  }
}`;

  var SANTA_SVG = `<svg class="xmas-fx-santa-svg" viewBox="0 0 640 190" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs><linearGradient id="xmas-fx-sleigh-red" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#EF4444" /><stop offset="55%" stop-color="#C81E1E" /><stop offset="100%" stop-color="#7F1D1D" /></linearGradient><linearGradient id="xmas-fx-sleigh-inner" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#991B1B" /><stop offset="100%" stop-color="#450A0A" /></linearGradient><linearGradient id="xmas-fx-gold" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#FEF08A" /><stop offset="45%" stop-color="#F59E0B" /><stop offset="100%" stop-color="#B45309" /></linearGradient><linearGradient id="xmas-fx-coat" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#EF4444" /><stop offset="100%" stop-color="#B91C1C" /></linearGradient><linearGradient id="xmas-fx-sack" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#D97706" /><stop offset="100%" stop-color="#78350F" /></linearGradient><radialGradient id="xmas-fx-rudolph-aura" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#FF3B3B" stop-opacity="0.95" /><stop offset="45%" stop-color="#EF4444" stop-opacity="0.45" /><stop offset="100%" stop-color="#EF4444" stop-opacity="0" /></radialGradient><filter id="xmas-fx-drop" x="-8%" y="-12%" width="118%" height="132%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#0F172A" flood-opacity="0.28" /></filter></defs><g filter="url(#xmas-fx-drop)"><!-- Magical Stardust Trail behind sleigh --><g class="xmas-fx-trail"><path d="M18 148 L21 141 L24 148 L31 151 L24 154 L21 161 L18 154 L11 151 Z" fill="#FDE047" class="xmas-fx-sparkle-1" /><path d="M44 134 L46 129 L48 134 L53 136 L48 138 L46 143 L44 138 L39 136 Z" fill="#FCA5A5" class="xmas-fx-sparkle-2" /><path d="M36 162 L37.5 158 L39 162 L43 163.5 L39 165 L37.5 169 L36 165 L32 163.5 Z" fill="#FFFFFF" class="xmas-fx-sparkle-1" /><circle cx="58" cy="148" r="2.6" fill="#FBBF24" class="xmas-fx-sparkle-2" /><circle cx="28" cy="136" r="2" fill="#EF4444" class="xmas-fx-sparkle-1" /><circle cx="12" cy="160" r="1.8" fill="#FEF08A" class="xmas-fx-sparkle-2" /></g><!-- Golden Reins & Harness Traces connecting Sleigh to Reindeer Team --><g fill="none" stroke-linecap="round"><!-- Lower harness trace --><path d="M222 118 Q268 124 308 106 Q368 112 430 96 Q492 102 554 84" stroke="#DC2626" stroke-width="2.2" opacity="0.92" /><!-- Upper golden control reins from Santa's hand --><path d="M196 98 Q264 114 345 101 Q405 104 467 91 Q525 94 590 79" stroke="url(#xmas-fx-gold)" stroke-width="2" /><path d="M196 101 Q266 118 348 104 Q408 107 470 94 Q528 97 592 82" stroke="#FEF08A" stroke-width="0.9" opacity="0.75" /></g><!-- Sleigh Back Inner Wall --><path d="M74 96 C92 94 110 104 126 106 L208 104 C216 98 223 94 228 96 L216 136 L88 136 Z" fill="url(#xmas-fx-sleigh-inner)" /><!-- Overflowing Gift Sack & Wrapped Presents inside Sleigh --><g><!-- Candy Cane peeking out --><path d="M98 84 L98 67 C98 60 108 60 108 67" stroke="#FFFFFF" stroke-width="5.2" stroke-linecap="round" fill="none" /><path d="M98 84 L98 67 C98 60 108 60 108 67" stroke="#DC2626" stroke-width="5.2" stroke-dasharray="4 4" stroke-linecap="round" fill="none" /><!-- Emerald Gift Box --><g transform="translate(84, 76) rotate(-12)"><rect x="0" y="0" width="24" height="22" rx="2.5" fill="#15803D" stroke="#14532D" stroke-width="1" /><rect x="10" y="0" width="4" height="22" fill="#FBBF24" /><rect x="0" y="9" width="24" height="4" fill="#FBBF24" /><path d="M12 0 C8 -6 3 -4 7 0 C11 0 13 0 17 0 C21 -4 16 -6 12 0 Z" fill="#FDE047" /></g><!-- Cream & Red Gift Box --><g transform="translate(111, 79) rotate(9)"><rect x="0" y="0" width="22" height="20" rx="2.5" fill="#FEF2F2" stroke="#E2E8F0" stroke-width="1" /><rect x="9" y="0" width="4" height="20" fill="#DC2626" /><rect x="0" y="8" width="22" height="4" fill="#DC2626" /><path d="M11 0 C7 -5 3 -3 7 0 C11 0 11 0 15 0 C19 -3 15 -5 11 0 Z" fill="#EF4444" /></g><!-- Big Bulging Toy Sack --><path d="M84 124 C78 106 86 88 106 86 C125 84 138 96 138 118 L134 128 Z" fill="url(#xmas-fx-sack)" /><path d="M98 94 C106 98 116 98 124 94" stroke="#92400E" stroke-width="1.6" fill="none" opacity="0.65" /><path d="M92 106 C105 111 119 110 130 104" stroke="#78350F" stroke-width="1.5" fill="none" opacity="0.45" /></g><!-- Santa Claus Seated Cheerfully in the Sleigh --><g><!-- Santa's Raised Waving Back Arm --><g class="xmas-fx-santa-wave"><path d="M153 89 C143 81 136 72 135 62" stroke="#B91C1C" stroke-width="11" stroke-linecap="round" fill="none" /><circle cx="136" cy="64" r="6" fill="#FFFFFF" /><circle cx="134" cy="57" r="6" fill="#15803D" /><circle cx="139" cy="59" r="3" fill="#15803D" /></g><!-- Santa's Plush Coat Torso --><path d="M140 120 C138 98 148 82 164 82 C179 82 187 95 186 120 Z" fill="url(#xmas-fx-coat)" /><!-- White Fur Center Trim --><path d="M167 84 L170 118" stroke="#FFFFFF" stroke-width="5.5" stroke-linecap="round" /><!-- Black Belt & Gold Buckle --><path d="M142 107 Q164 112 185 106" stroke="#1E293B" stroke-width="6" fill="none" /><rect x="163" y="103.5" width="9.5" height="8" rx="1.6" fill="none" stroke="#FBBF24" stroke-width="2.2" /><!-- Santa's Head --><circle cx="165" cy="69" r="13.5" fill="#FDE2C8" /><!-- Rosy Cheek --><ellipse cx="171.5" cy="72" rx="3.4" ry="2.2" fill="#FB7185" opacity="0.55" /><!-- Friendly Eye & Gold Glasses --><circle cx="172.5" cy="67.5" r="1.8" fill="#1E293B" /><circle cx="173" cy="67" r="0.6" fill="#FFFFFF" /><circle cx="172.5" cy="68" r="4.3" fill="none" stroke="#F59E0B" stroke-width="1" /><!-- Button Nose --><circle cx="179" cy="70.5" r="2.8" fill="#F4A592" /><!-- Lush Multi-Lobed White Beard & Mustache --><path d="M155 72 C154 83 160 94 170 95 C179 96 185 88 184 78 C182 74 177 73 171 74 C165 75 159 73 155 72 Z" fill="#FFFFFF" /><path d="M167 74 C172 72 178 72 183 75 C180 79 174 79 170 76 Z" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="0.6" /><!-- Jolly Smile peeking through beard --><path d="M172 79 Q175.5 82 178.5 79" stroke="#DC2626" stroke-width="1.6" stroke-linecap="round" fill="none" /><!-- Classic Red Santa Hat with Flowing Tail & Bouncing Pom-Pom --><path d="M152 60 C156 47 172 47 178 58 L152 60 Z" fill="#DC2626" /><path d="M156 54 C146 50 138 54 134 61 C141 62 149 60 155 60 Z" fill="#B91C1C" /><!-- Plush White Fur Hat Brim --><rect x="150" y="56.5" width="30" height="7" rx="3.5" fill="#FFFFFF" /><!-- Bouncing Pom-Pom --><circle cx="132" cy="61.5" r="5" fill="#FFFFFF" class="xmas-fx-pompom" /><!-- Santa's Front Arm Holding the Golden Reins --><path d="M156 93 C166 101 180 102 193 99" stroke="#DC2626" stroke-width="10.5" stroke-linecap="round" fill="none" /><circle cx="189" cy="99.5" r="5.5" fill="#FFFFFF" /><circle cx="195.5" cy="99" r="5.2" fill="#15803D" /></g><!-- Ornate Golden Sleigh Runners & Struts --><g fill="none" stroke="url(#xmas-fx-gold)" stroke-linecap="round" stroke-linejoin="round"><!-- Vertical Struts --><path d="M98 134 L94 155" stroke-width="4.2" /><path d="M148 136 L148 155" stroke-width="4.2" /><path d="M196 134 L200 155" stroke-width="4.2" /><!-- Curved Front-Scroll Runner --><path d="M58 148 C54 152 57 156 64 156 L216 156 C234 156 247 144 245 129 C243 118 230 118 228 127 C227 133 233 136 236 132" stroke-width="5.2" /></g><!-- Foreground Ornate Crimson Sleigh Hull --><path d="M68 94 C78 92 86 99 95 106 C106 114 128 116 152 114 C176 112 196 108 214 96 C221 91 229 93 230 99 C232 108 222 122 208 133 C196 141 168 142 132 142 C98 142 80 134 72 118 C67 109 63 96 68 94 Z" fill="url(#xmas-fx-sleigh-red)" stroke="url(#xmas-fx-gold)" stroke-width="3.2" /><!-- Glossy Sleigh Side Highlight & Golden Snowflake Filigree --><path d="M84 117 C110 129 166 130 206 114" stroke="#FDE68A" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.85" /><g transform="translate(148, 127)" stroke="#FDE047" stroke-width="1.5" stroke-linecap="round"><line x1="-6" y1="0" x2="6" y2="0" /><line x1="0" y1="-6" x2="0" y2="6" /><line x1="-4.2" y1="-4.2" x2="4.2" y2="4.2" /><line x1="-4.2" y1="4.2" x2="4.2" y2="-4.2" /><circle cx="0" cy="0" r="2" fill="#FEF08A" stroke="none" /></g><!-- Front Sleigh Golden Finial Curl --><circle cx="222" cy="96" r="3.6" fill="url(#xmas-fx-gold)" /><!-- Team of 3 Animated Galloping Reindeer --><g transform="translate(312, 108) scale(0.94)"><defs><linearGradient id="xmas-fx-deer-312" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#B07B4F" /><stop offset="100%" stop-color="#7C4D2B" /></linearGradient></defs><!-- Far Back Leg --><g class="xmas-fx-leg-back xmas-fx-phase-1"><path d="M-24 6 L-36 22 L-45 26" stroke="#7C4D2B" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M-44 25.5 L-49 27.5" stroke="#271810" stroke-width="5.5" stroke-linecap="round" /></g><!-- Far Front Leg --><g class="xmas-fx-leg-front xmas-fx-phase-1"><path d="M14 5 L28 14 L38 6" stroke="#7C4D2B" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M37 7 L41 3.5" stroke="#271810" stroke-width="5.2" stroke-linecap="round" /></g><!-- Back Antler --><path d="M35 -36 C32 -46 27 -53 22 -56 M29 -49 L35 -54 M26 -52 L21 -50" stroke="#D6B28D" stroke-width="2.3" stroke-linecap="round" fill="none" /><!-- Fluffy Tail --><path d="M-33 -1 C-41 -6 -43 -13 -37 -12 C-33 -11 -31 -6 -30 -3 Z" fill="#F8EDE3" /><!-- Near Back Leg --><g class="xmas-fx-leg-back xmas-fx-phase-1-alt"><path d="M-20 7 L-30 25 L-38 30" stroke="url(#xmas-fx-deer-312)" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M-37 29.5 L-42 32" stroke="#1E120B" stroke-width="5.8" stroke-linecap="round" /></g><!-- Main Body & Arching Neck --><path d="M-34 2 C-34 -11 -16 -15 6 -12 C18 -10 26 -17 31 -27 C35 -34 43 -34 45 -27 C46 -20 40 -11 33 -3 C27 7 14 14 -6 14 C-22 14 -34 10 -34 2 Z" fill="url(#xmas-fx-deer-312)" /><!-- Soft Cream Belly & Chest Highlight --><path d="M-21 10 C-8 13 8 12 19 6 C25 2 28 -3 27 -6 C21 2 9 7 -6 8 C-14 8 -19 7 -21 10 Z" fill="#F5DFC6" opacity="0.88" /><!-- Near Front Leg --><g class="xmas-fx-leg-front xmas-fx-phase-1-alt"><path d="M18 6 L31 18 L43 11" stroke="url(#xmas-fx-deer-312)" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M42 11.5 L46.5 9" stroke="#1E120B" stroke-width="5.6" stroke-linecap="round" /></g><!-- Head & Expressive Muzzle --><path d="M33 -33 C37 -38 46 -37 51 -32 C55 -29 57 -26 55 -23 C53 -20 46 -20 40 -22 C35 -23 31 -28 33 -33 Z" fill="url(#xmas-fx-deer-312)" /><ellipse cx="48" cy="-24" rx="5.5" ry="3.2" fill="#EBD0B3" opacity="0.7" /><!-- Alert Ear --><path d="M33 -34 C29 -41 25 -40 27 -34 C28 -31 31 -31 33 -34 Z" fill="#7C4D2B" /><path d="M32 -34 C29.5 -38 27.5 -37.5 28.5 -34.5 Z" fill="#F1C6B0" /><!-- Front Antler --><path d="M39 -36 C41 -47 46 -54 52 -57 M43 -47 L38 -52 M46 -51 L53 -50 M42 -43 L48 -44" stroke="#E7CBA9" stroke-width="2.6" stroke-linecap="round" fill="none" /><!-- Eye with Catchlight --><circle cx="43.5" cy="-30.5" r="2.2" fill="#1C1917" /><circle cx="44.2" cy="-31.2" r="0.8" fill="#FFFFFF" /><!-- Nose (Rudolph glows bright Christmas red!) --><circle cx="55" cy="-26" r="2.6" fill="#291A12" /><circle cx="55.6" cy="-26.7" r="0.7" fill="#FFFFFF" opacity="0.6" /><!-- Festive Saddle Strap & Collar with Golden Jingle Bell --><path d="M-2 -13 C1 -4 1 6 -3 14" stroke="#DC2626" stroke-width="4.5" stroke-linecap="round" fill="none" /><path d="M-2 -13 C1 -4 1 6 -3 14" stroke="#FBBF24" stroke-width="1.2" stroke-dasharray="2 3" stroke-linecap="round" fill="none" /><path d="M24 -16 C28 -10 32 -5 36 -5" stroke="#DC2626" stroke-width="4.6" stroke-linecap="round" fill="none" /><circle cx="36.5" cy="-4" r="3.8" fill="url(#xmas-fx-gold)" stroke="#92400E" stroke-width="0.7" /><circle cx="35.6" cy="-5" r="1" fill="#FEF9C3" /></g><g transform="translate(432, 97) scale(0.98)"><defs><linearGradient id="xmas-fx-deer-432" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#C08552" /><stop offset="100%" stop-color="#87542D" /></linearGradient></defs><!-- Far Back Leg --><g class="xmas-fx-leg-back xmas-fx-phase-2"><path d="M-24 6 L-36 22 L-45 26" stroke="#87542D" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M-44 25.5 L-49 27.5" stroke="#271810" stroke-width="5.5" stroke-linecap="round" /></g><!-- Far Front Leg --><g class="xmas-fx-leg-front xmas-fx-phase-2"><path d="M14 5 L28 14 L38 6" stroke="#87542D" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M37 7 L41 3.5" stroke="#271810" stroke-width="5.2" stroke-linecap="round" /></g><!-- Back Antler --><path d="M35 -36 C32 -46 27 -53 22 -56 M29 -49 L35 -54 M26 -52 L21 -50" stroke="#D6B28D" stroke-width="2.3" stroke-linecap="round" fill="none" /><!-- Fluffy Tail --><path d="M-33 -1 C-41 -6 -43 -13 -37 -12 C-33 -11 -31 -6 -30 -3 Z" fill="#F8EDE3" /><!-- Near Back Leg --><g class="xmas-fx-leg-back xmas-fx-phase-2-alt"><path d="M-20 7 L-30 25 L-38 30" stroke="url(#xmas-fx-deer-432)" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M-37 29.5 L-42 32" stroke="#1E120B" stroke-width="5.8" stroke-linecap="round" /></g><!-- Main Body & Arching Neck --><path d="M-34 2 C-34 -11 -16 -15 6 -12 C18 -10 26 -17 31 -27 C35 -34 43 -34 45 -27 C46 -20 40 -11 33 -3 C27 7 14 14 -6 14 C-22 14 -34 10 -34 2 Z" fill="url(#xmas-fx-deer-432)" /><!-- Soft Cream Belly & Chest Highlight --><path d="M-21 10 C-8 13 8 12 19 6 C25 2 28 -3 27 -6 C21 2 9 7 -6 8 C-14 8 -19 7 -21 10 Z" fill="#F5DFC6" opacity="0.88" /><!-- Near Front Leg --><g class="xmas-fx-leg-front xmas-fx-phase-2-alt"><path d="M18 6 L31 18 L43 11" stroke="url(#xmas-fx-deer-432)" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M42 11.5 L46.5 9" stroke="#1E120B" stroke-width="5.6" stroke-linecap="round" /></g><!-- Head & Expressive Muzzle --><path d="M33 -33 C37 -38 46 -37 51 -32 C55 -29 57 -26 55 -23 C53 -20 46 -20 40 -22 C35 -23 31 -28 33 -33 Z" fill="url(#xmas-fx-deer-432)" /><ellipse cx="48" cy="-24" rx="5.5" ry="3.2" fill="#EBD0B3" opacity="0.7" /><!-- Alert Ear --><path d="M33 -34 C29 -41 25 -40 27 -34 C28 -31 31 -31 33 -34 Z" fill="#87542D" /><path d="M32 -34 C29.5 -38 27.5 -37.5 28.5 -34.5 Z" fill="#F1C6B0" /><!-- Front Antler --><path d="M39 -36 C41 -47 46 -54 52 -57 M43 -47 L38 -52 M46 -51 L53 -50 M42 -43 L48 -44" stroke="#E7CBA9" stroke-width="2.6" stroke-linecap="round" fill="none" /><!-- Eye with Catchlight --><circle cx="43.5" cy="-30.5" r="2.2" fill="#1C1917" /><circle cx="44.2" cy="-31.2" r="0.8" fill="#FFFFFF" /><!-- Nose (Rudolph glows bright Christmas red!) --><circle cx="55" cy="-26" r="2.6" fill="#291A12" /><circle cx="55.6" cy="-26.7" r="0.7" fill="#FFFFFF" opacity="0.6" /><!-- Festive Saddle Strap & Collar with Golden Jingle Bell --><path d="M-2 -13 C1 -4 1 6 -3 14" stroke="#15803D" stroke-width="4.5" stroke-linecap="round" fill="none" /><path d="M-2 -13 C1 -4 1 6 -3 14" stroke="#FBBF24" stroke-width="1.2" stroke-dasharray="2 3" stroke-linecap="round" fill="none" /><path d="M24 -16 C28 -10 32 -5 36 -5" stroke="#15803D" stroke-width="4.6" stroke-linecap="round" fill="none" /><circle cx="36.5" cy="-4" r="3.8" fill="url(#xmas-fx-gold)" stroke="#92400E" stroke-width="0.7" /><circle cx="35.6" cy="-5" r="1" fill="#FEF9C3" /></g><g transform="translate(556, 84) scale(1.03)"><defs><linearGradient id="xmas-fx-deer-556" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#C98A55" /><stop offset="100%" stop-color="#8C5228" /></linearGradient></defs><!-- Far Back Leg --><g class="xmas-fx-leg-back xmas-fx-phase-3"><path d="M-24 6 L-36 22 L-45 26" stroke="#8C5228" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M-44 25.5 L-49 27.5" stroke="#271810" stroke-width="5.5" stroke-linecap="round" /></g><!-- Far Front Leg --><g class="xmas-fx-leg-front xmas-fx-phase-3"><path d="M14 5 L28 14 L38 6" stroke="#8C5228" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M37 7 L41 3.5" stroke="#271810" stroke-width="5.2" stroke-linecap="round" /></g><!-- Back Antler --><path d="M35 -36 C32 -46 27 -53 22 -56 M29 -49 L35 -54 M26 -52 L21 -50" stroke="#D6B28D" stroke-width="2.3" stroke-linecap="round" fill="none" /><!-- Fluffy Tail --><path d="M-33 -1 C-41 -6 -43 -13 -37 -12 C-33 -11 -31 -6 -30 -3 Z" fill="#F8EDE3" /><!-- Near Back Leg --><g class="xmas-fx-leg-back xmas-fx-phase-3-alt"><path d="M-20 7 L-30 25 L-38 30" stroke="url(#xmas-fx-deer-556)" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M-37 29.5 L-42 32" stroke="#1E120B" stroke-width="5.8" stroke-linecap="round" /></g><!-- Main Body & Arching Neck --><path d="M-34 2 C-34 -11 -16 -15 6 -12 C18 -10 26 -17 31 -27 C35 -34 43 -34 45 -27 C46 -20 40 -11 33 -3 C27 7 14 14 -6 14 C-22 14 -34 10 -34 2 Z" fill="url(#xmas-fx-deer-556)" /><!-- Soft Cream Belly & Chest Highlight --><path d="M-21 10 C-8 13 8 12 19 6 C25 2 28 -3 27 -6 C21 2 9 7 -6 8 C-14 8 -19 7 -21 10 Z" fill="#F5DFC6" opacity="0.88" /><!-- Near Front Leg --><g class="xmas-fx-leg-front xmas-fx-phase-3-alt"><path d="M18 6 L31 18 L43 11" stroke="url(#xmas-fx-deer-556)" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round" fill="none" /><path d="M42 11.5 L46.5 9" stroke="#1E120B" stroke-width="5.6" stroke-linecap="round" /></g><!-- Head & Expressive Muzzle --><path d="M33 -33 C37 -38 46 -37 51 -32 C55 -29 57 -26 55 -23 C53 -20 46 -20 40 -22 C35 -23 31 -28 33 -33 Z" fill="url(#xmas-fx-deer-556)" /><ellipse cx="48" cy="-24" rx="5.5" ry="3.2" fill="#EBD0B3" opacity="0.7" /><!-- Alert Ear --><path d="M33 -34 C29 -41 25 -40 27 -34 C28 -31 31 -31 33 -34 Z" fill="#8C5228" /><path d="M32 -34 C29.5 -38 27.5 -37.5 28.5 -34.5 Z" fill="#F1C6B0" /><!-- Front Antler --><path d="M39 -36 C41 -47 46 -54 52 -57 M43 -47 L38 -52 M46 -51 L53 -50 M42 -43 L48 -44" stroke="#E7CBA9" stroke-width="2.6" stroke-linecap="round" fill="none" /><!-- Eye with Catchlight --><circle cx="43.5" cy="-30.5" r="2.2" fill="#1C1917" /><circle cx="44.2" cy="-31.2" r="0.8" fill="#FFFFFF" /><!-- Nose (Rudolph glows bright Christmas red!) --><circle cx="55.5" cy="-26" r="11" fill="url(#xmas-fx-rudolph-aura)" class="xmas-fx-rudolph-glow" /><circle cx="55.5" cy="-26" r="4.1" fill="#EF4444" stroke="#FCA5A5" stroke-width="0.9" /><circle cx="56.6" cy="-27.2" r="1.3" fill="#FFFFFF" opacity="0.9" /><!-- Festive Saddle Strap & Collar with Golden Jingle Bell --><path d="M-2 -13 C1 -4 1 6 -3 14" stroke="#DC2626" stroke-width="4.5" stroke-linecap="round" fill="none" /><path d="M-2 -13 C1 -4 1 6 -3 14" stroke="#FBBF24" stroke-width="1.2" stroke-dasharray="2 3" stroke-linecap="round" fill="none" /><path d="M24 -16 C28 -10 32 -5 36 -5" stroke="#DC2626" stroke-width="4.6" stroke-linecap="round" fill="none" /><circle cx="36.5" cy="-4" r="3.8" fill="url(#xmas-fx-gold)" stroke="#92400E" stroke-width="0.7" /><circle cx="35.6" cy="-5" r="1" fill="#FEF9C3" /></g></g></svg>`;
  var CORNER_TL_SVG = `<svg class="xmas-fx-corner-svg" viewBox="0 0 220 195" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs><linearGradient id="xmas-c-pine-dark" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#14532D" /><stop offset="100%" stop-color="#052E16" /></linearGradient><linearGradient id="xmas-c-pine-mid" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#16A34A" /><stop offset="100%" stop-color="#14532D" /></linearGradient><radialGradient id="xmas-c-bauble-red" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#FCA5A5" /><stop offset="35%" stop-color="#EF4444" /><stop offset="80%" stop-color="#B91C1C" /><stop offset="100%" stop-color="#7F1D1D" /></radialGradient><radialGradient id="xmas-c-bauble-gold" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#FEF9C3" /><stop offset="40%" stop-color="#FBBF24" /><stop offset="85%" stop-color="#D97706" /><stop offset="100%" stop-color="#92400E" /></radialGradient><linearGradient id="xmas-c-ribbon" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#EF4444" /><stop offset="100%" stop-color="#991B1B" /></linearGradient><filter id="xmas-c-shadow" x="-15%" y="-15%" width="135%" height="135%"><feDropShadow dx="0" dy="4" stdDeviation="3.5" flood-color="#0F172A" flood-opacity="0.28" /></filter></defs><g filter="url(#xmas-c-shadow)"><!-- Hanging Ornaments (swaying gently behind front pine needles) --><!-- Left Hanging Golden Bell --><g class="xmas-fx-ornament-sway xmas-fx-sway-1" style="transform-origin: 54px 36px;"><line x1="54" y1="36" x2="54" y2="96" stroke="#FBBF24" stroke-width="1.6" /><g transform="translate(54, 108)"><path d="M-14 14 C-13 -4 -8 -14 0 -14 C8 -14 13 -4 14 14 C16 17 17 20 14 21 L-14 21 C-17 20 -16 17 -14 14 Z" fill="url(#xmas-c-bauble-gold)" stroke="#92400E" stroke-width="0.9" /><ellipse cx="0" cy="21" rx="13" ry="3.2" fill="#B45309" /><circle cx="0" cy="23.5" r="4" fill="#FDE047" stroke="#92400E" stroke-width="0.8" /><path d="M-6 -6 C-4 -10 -1 -11 2 -9" stroke="#FEF9C3" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.8" /></g></g><!-- Center Hanging Large Christmas Red Bauble --><g class="xmas-fx-ornament-sway xmas-fx-sway-2" style="transform-origin: 118px 26px;"><line x1="118" y1="26" x2="118" y2="76" stroke="#FBBF24" stroke-width="1.6" /><rect x="113" y="74" width="10" height="6" rx="1.5" fill="url(#xmas-c-bauble-gold)" /><circle cx="118" cy="98" r="19" fill="url(#xmas-c-bauble-red)" stroke="#7F1D1D" stroke-width="0.8" /><path d="M101 98 Q118 106 135 98" stroke="#FDE047" stroke-width="2" fill="none" opacity="0.9" /><path d="M104 91 Q118 98 132 91" stroke="#FEF08A" stroke-width="1.1" stroke-dasharray="2.5 3" fill="none" opacity="0.85" /><ellipse cx="111" cy="89" rx="4.5" ry="2.8" transform="rotate(-28 111 89)" fill="#FFFFFF" opacity="0.55" /></g><!-- Right Hanging Small Gold Bauble --><g class="xmas-fx-ornament-sway xmas-fx-sway-3" style="transform-origin: 168px 14px;"><line x1="168" y1="14" x2="168" y2="54" stroke="#FBBF24" stroke-width="1.5" /><rect x="164" y="52" width="8" height="5" rx="1.2" fill="#B45309" /><circle cx="168" cy="69" r="13" fill="url(#xmas-c-bauble-gold)" stroke="#92400E" stroke-width="0.7" /><path d="M168 62 L170 67 L175 69 L170 71 L168 76 L166 71 L161 69 L166 67 Z" fill="#FFFBEB" opacity="0.85" /><ellipse cx="163.5" cy="63.5" rx="3" ry="1.8" transform="rotate(-25 163.5 63.5)" fill="#FFFFFF" opacity="0.65" /></g><!-- Lush Layered Evergreen Pine Boughs anchored to Top-Left Corner (0,0) --><!-- Back Dark Pine Layer --><path d="M-8 -8 L208 -8 C196 14 176 28 152 30 C138 44 114 48 92 46 C76 68 58 88 38 112 C28 138 14 162 -8 178 Z" fill="url(#xmas-c-pine-dark)" /><!-- Individual Sculpted Pine Needles & Fronds --><path d="M-4 0 C45 4 98 2 148 16 C125 28 96 34 66 28 C44 52 24 84 14 128 C2 108 -6 72 -4 0 Z" fill="url(#xmas-c-pine-mid)" /><path d="M-4 18 C34 20 66 16 96 24 C74 38 50 42 28 40 C22 62 14 88 2 110 Z" fill="#15803D" /><path d="M88 -4 C126 0 162 2 198 6 C178 20 152 24 124 18 Z" fill="#15803D" /><path d="M-4 66 C14 78 24 98 20 124 C10 138 4 152 -6 166 Z" fill="#166534" /><!-- Frosted Snow Accents along Pine Tips --><path d="M164 6 C176 4 188 5 196 9 C185 13 173 12 164 6 Z" fill="#F8FAFC" opacity="0.88" /><path d="M98 18 C110 15 124 17 132 23 C120 26 106 24 98 18 Z" fill="#F8FAFC" opacity="0.82" /><path d="M12 114 C20 122 22 134 15 144 C10 135 8 124 12 114 Z" fill="#F8FAFC" opacity="0.85" /><!-- Golden Bead Garland draped along Corner --><path d="M-2 68 Q46 58 76 26 Q118 32 166 4" stroke="#FDE047" stroke-width="2.4" stroke-dasharray="1 7" stroke-linecap="round" fill="none" /><!-- Classic Crimson Satin Bow & Holly Berries Cluster --><g transform="translate(46, 36) rotate(-18)"><!-- Ribbon Tails --><path d="M-4 8 L-22 36 L-10 30 L-3 38 L2 10 Z" fill="#991B1B" /><path d="M6 8 L24 34 L12 29 L6 38 L0 10 Z" fill="#B91C1C" /><!-- Bow Loops --><path d="M0 0 C-18 -16 -32 -2 -26 10 C-20 20 -6 10 0 4 Z" fill="url(#xmas-c-ribbon)" stroke="#FCA5A5" stroke-width="0.7" /><path d="M0 0 C18 -16 32 -2 26 10 C20 20 6 10 0 4 Z" fill="url(#xmas-c-ribbon)" stroke="#FCA5A5" stroke-width="0.7" /><!-- Center Knot --><circle cx="0" cy="3" r="6.5" fill="#DC2626" stroke="#FEF08A" stroke-width="1" /></g><!-- Holly Berry Accents --><g><circle cx="90" cy="20" r="4" fill="#DC2626" /><circle cx="97" cy="24" r="3.8" fill="#EF4444" /><circle cx="89" cy="27" r="3.6" fill="#B91C1C" /><circle cx="96" cy="22.8" r="1.1" fill="#FFFFFF" opacity="0.75" /></g><g><circle cx="18" cy="84" r="3.8" fill="#DC2626" /><circle cx="24" cy="90" r="3.5" fill="#EF4444" /><circle cx="16" cy="92" r="3.4" fill="#B91C1C" /><circle cx="23.2" cy="88.8" r="1" fill="#FFFFFF" opacity="0.75" /></g><!-- Subtle Twinkling Stars --><path d="M84 62 L86 57 L88 62 L93 64 L88 66 L86 71 L84 66 L79 64 Z" fill="#FDE047" class="xmas-fx-sparkle-1" /><path d="M148 44 L149.5 40 L151 44 L155 45.5 L151 47 L149.5 51 L148 47 L144 45.5 Z" fill="#FFFFFF" class="xmas-fx-sparkle-2" /></g></svg>`;
  var CORNER_BL_SVG = `<svg class="xmas-fx-corner-svg" viewBox="0 0 215 235" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs><linearGradient id="xmas-bl-tree1" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#16A34A" /><stop offset="55%" stop-color="#15803D" /><stop offset="100%" stop-color="#14532D" /></linearGradient><linearGradient id="xmas-bl-tree2" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#22C55E" /><stop offset="60%" stop-color="#15803D" /><stop offset="100%" stop-color="#052E16" /></linearGradient><linearGradient id="xmas-bl-snow" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#FFFFFF" /><stop offset="100%" stop-color="#E2E8F0" /></linearGradient><linearGradient id="xmas-bl-star" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#FEF9C3" /><stop offset="50%" stop-color="#FBBF24" /><stop offset="100%" stop-color="#D97706" /></linearGradient><radialGradient id="xmas-bl-star-glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#FDE047" stop-opacity="0.85" /><stop offset="100%" stop-color="#FDE047" stop-opacity="0" /></radialGradient><filter id="xmas-bl-shadow" x="-12%" y="-12%" width="128%" height="128%"><feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#0F172A" flood-opacity="0.25" /></filter></defs><g filter="url(#xmas-bl-shadow)"><!-- Soft Snow Mound at Bottom-Left Corner --><path d="M-8 240 L-8 196 C26 184 74 186 116 198 C154 208 184 218 206 240 Z" fill="url(#xmas-bl-snow)" stroke="#CBD5E1" stroke-width="1" /><!-- Tree Trunk --><rect x="66" y="180" width="22" height="24" rx="2" fill="#78350F" /><rect x="74" y="180" width="7" height="24" fill="#92400E" opacity="0.6" /><!-- Tier 4 (Bottom Widest Evergreen Tier) --><path d="M77 116 L146 184 C126 191 102 192 77 188 C52 192 28 191 8 184 Z" fill="url(#xmas-bl-tree1)" /><!-- Snow fringe on Tier 4 --><path d="M12 182 C26 188 42 187 54 182 C44 178 28 176 12 182 Z" fill="#F8FAFC" opacity="0.9" /><path d="M102 182 C116 188 132 187 143 182 C131 176 115 177 102 182 Z" fill="#F8FAFC" opacity="0.9" /><!-- Tier 3 --><path d="M77 84 L134 148 C114 156 96 156 77 152 C58 156 40 156 20 148 Z" fill="url(#xmas-bl-tree2)" /><path d="M24 146 C38 152 52 151 64 146 C52 141 36 141 24 146 Z" fill="#F8FAFC" opacity="0.88" /><!-- Tier 2 --><path d="M77 54 L120 112 C104 119 90 119 77 115 C64 119 50 119 34 112 Z" fill="url(#xmas-bl-tree1)" /><path d="M88 112 C100 117 110 116 118 111 C108 106 96 107 88 112 Z" fill="#F8FAFC" opacity="0.85" /><!-- Tier 1 (Top Crown) --><path d="M77 28 L106 78 C96 84 86 84 77 81 C68 84 58 84 48 78 Z" fill="url(#xmas-bl-tree2)" /><!-- Draped Golden Tinsel Garlands --><path d="M52 75 Q77 92 103 74" stroke="#FDE047" stroke-width="2.6" stroke-linecap="round" fill="none" /><path d="M39 111 Q77 132 117 109" stroke="#FBBF24" stroke-width="2.8" stroke-linecap="round" fill="none" /><path d="M24 147 Q77 172 132 146" stroke="#FDE047" stroke-width="3" stroke-linecap="round" fill="none" /><!-- Festive Red & Gold Baubles + Twinkling Fairy Lights --><circle cx="66" cy="70" r="4" fill="#EF4444" /><circle cx="88" cy="76" r="3.6" fill="#FDE047" class="xmas-fx-light-a" /><circle cx="56" cy="104" r="4.5" fill="#FBBF24" class="xmas-fx-light-b" /><circle cx="80" cy="112" r="4.8" fill="#DC2626" /><circle cx="101" cy="102" r="4" fill="#FFFFFF" class="xmas-fx-light-a" /><circle cx="44" cy="142" r="4.6" fill="#EF4444" /><circle cx="72" cy="148" r="4.4" fill="#FDE047" class="xmas-fx-light-b" /><circle cx="96" cy="140" r="5" fill="#DC2626" /><circle cx="114" cy="148" r="4" fill="#FDE047" class="xmas-fx-light-a" /><circle cx="34" cy="174" r="4.5" fill="#FDE047" class="xmas-fx-light-b" /><circle cx="62" cy="176" r="5" fill="#EF4444" /><circle cx="90" cy="172" r="4.5" fill="#FFFFFF" class="xmas-fx-light-a" /><circle cx="122" cy="176" r="5" fill="#DC2626" /><!-- Glowing Topper Star --><circle cx="77" cy="24" r="18" fill="url(#xmas-bl-star-glow)" class="xmas-fx-light-a" /><path d="M77 7 L81.4 17.6 L93 18.6 L84 26 L86.8 37.2 L77 31 L67.2 37.2 L70 26 L61 18.6 L72.6 17.6 Z" fill="url(#xmas-bl-star)" stroke="#B45309" stroke-width="0.9" /><!-- Wrapped Gift Boxes at Base of Tree --><!-- Red Gift Box (Left) --><g transform="translate(18, 184)"><rect x="0" y="0" width="38" height="32" rx="3" fill="#DC2626" stroke="#991B1B" stroke-width="1" /><rect x="16" y="0" width="6" height="32" fill="#FBBF24" /><rect x="0" y="13" width="38" height="6" fill="#FBBF24" /><path d="M19 0 C12 -9 4 -5 10 0 C16 0 22 0 28 0 C34 -5 26 -9 19 0 Z" fill="#FDE047" /></g><!-- Cream & Red Gift Box (Center Front) --><g transform="translate(64, 192)"><rect x="0" y="0" width="34" height="28" rx="3" fill="#FFFBEB" stroke="#E2E8F0" stroke-width="1" /><rect x="14" y="0" width="6" height="28" fill="#DC2626" /><rect x="0" y="11" width="34" height="5.5" fill="#DC2626" /><path d="M17 0 C11 -8 4 -4 9 0 C15 0 19 0 25 0 C30 -4 23 -8 17 0 Z" fill="#EF4444" /></g><!-- Emerald Gift Box (Right) --><g transform="translate(106, 186)"><rect x="0" y="0" width="42" height="34" rx="3" fill="#15803D" stroke="#14532D" stroke-width="1" /><rect x="18" y="0" width="6.5" height="34" fill="#EF4444" /><rect x="0" y="14" width="42" height="6" fill="#EF4444" /><path d="M21 0 C14 -9 6 -5 12 0 C18 0 24 0 30 0 C36 -5 28 -9 21 0 Z" fill="#FCA5A5" /></g><!-- Sparkle Stars --><path d="M136 80 L138 75 L140 80 L145 82 L140 84 L138 89 L136 84 L131 82 Z" fill="#FDE047" class="xmas-fx-sparkle-2" /><path d="M26 98 L27.5 94 L29 98 L33 99.5 L29 101 L27.5 105 L26 101 L22 99.5 Z" fill="#FFFFFF" class="xmas-fx-sparkle-1" /></g></svg>`;
  var CORNER_BR_SVG = `<svg class="xmas-fx-corner-svg" viewBox="0 0 220 215" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs><radialGradient id="xmas-br-snowball" cx="38%" cy="32%" r="70%"><stop offset="0%" stop-color="#FFFFFF" /><stop offset="72%" stop-color="#F1F5F9" /><stop offset="100%" stop-color="#CBD5E1" /></radialGradient><linearGradient id="xmas-br-snowground" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#FFFFFF" /><stop offset="100%" stop-color="#E2E8F0" /></linearGradient><linearGradient id="xmas-br-scarf" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#EF4444" /><stop offset="100%" stop-color="#B91C1C" /></linearGradient><linearGradient id="xmas-br-hat" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#334155" /><stop offset="100%" stop-color="#0F172A" /></linearGradient><filter id="xmas-br-shadow" x="-12%" y="-12%" width="128%" height="128%"><feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#0F172A" flood-opacity="0.24" /></filter></defs><g filter="url(#xmas-br-shadow)"><!-- Soft Snowy Ground Drift anchored to Bottom-Right Corner --><path d="M12 220 C36 198 72 188 118 184 C162 180 194 186 228 192 L228 220 Z" fill="url(#xmas-br-snowground)" stroke="#CBD5E1" stroke-width="1" /><!-- Festive Gift Stack beside Snowman --><!-- Back Gold Gift --><g transform="translate(46, 158) rotate(-6)"><rect x="0" y="0" width="34" height="32" rx="3" fill="#F59E0B" stroke="#B45309" stroke-width="1" /><rect x="14" y="0" width="5.5" height="32" fill="#DC2626" /><rect x="0" y="13" width="34" height="5.5" fill="#DC2626" /><path d="M17 0 C11 -7 5 -4 10 0 C15 0 19 0 24 0 C29 -4 23 -7 17 0 Z" fill="#EF4444" /></g><!-- Front Crimson Gift --><g transform="translate(68, 170)"><rect x="0" y="0" width="40" height="32" rx="3" fill="#DC2626" stroke="#991B1B" stroke-width="1" /><rect x="17" y="0" width="6" height="32" fill="#FEF08A" /><rect x="0" y="13" width="40" height="6" fill="#FEF08A" /><path d="M20 0 C13 -8 6 -4 12 0 C18 0 22 0 28 0 C34 -4 27 -8 20 0 Z" fill="#FDE047" /></g><!-- Cheerful Illustrated Snowman --><g class="xmas-fx-snowman-bob" style="transform-origin: 152px 195px;"><!-- Left Twig Arm holding Striped Candy Cane --><path d="M126 118 L94 102 M103 106 L96 96" stroke="#78350F" stroke-width="4.2" stroke-linecap="round" fill="none" /><!-- Striped Candy Cane --><g transform="translate(93, 98) rotate(-18)"><path d="M0 24 L0 -6 C0 -14 12 -14 12 -6" stroke="#FFFFFF" stroke-width="5.2" stroke-linecap="round" fill="none" /><path d="M0 24 L0 -6 C0 -14 12 -14 12 -6" stroke="#DC2626" stroke-width="5.2" stroke-dasharray="4 4" stroke-linecap="round" fill="none" /></g><!-- Right Twig Arm waving cheerfully --><path d="M178 118 L204 98 M194 105 L202 108 M198 102 L201 92" stroke="#78350F" stroke-width="4.2" stroke-linecap="round" fill="none" /><!-- Lower Snowball --><circle cx="152" cy="162" r="37" fill="url(#xmas-br-snowball)" stroke="#CBD5E1" stroke-width="1.1" /><!-- Middle Snowball --><circle cx="152" cy="116" r="28" fill="url(#xmas-br-snowball)" stroke="#CBD5E1" stroke-width="1.1" /><!-- Head Snowball --><circle cx="152" cy="76" r="21" fill="url(#xmas-br-snowball)" stroke="#CBD5E1" stroke-width="1.1" /><!-- Coal Buttons --><circle cx="149" cy="112" r="3" fill="#1E293B" /><circle cx="148" cy="126" r="3" fill="#1E293B" /><circle cx="149" cy="150" r="3.2" fill="#1E293B" /><!-- Fluttering Christmas Red Knitted Scarf --><g class="xmas-fx-scarf-wave" style="transform-origin: 132px 96px;"><path d="M132 94 C118 102 110 116 114 132 L127 128 C124 116 128 106 138 98 Z" fill="#B91C1C" /><path d="M115 129 L112 135 M119 128 L117 135 M124 127 L123 134" stroke="#FDE047" stroke-width="1.6" stroke-linecap="round" /></g><!-- Scarf Neck Collar --><path d="M132 90 Q152 100 172 90 C174 96 172 101 168 102 Q152 108 136 102 C131 100 130 95 132 90 Z" fill="url(#xmas-br-scarf)" /><path d="M137 96 Q152 102 167 96" stroke="#FEF08A" stroke-width="1.5" stroke-dasharray="3 4" stroke-linecap="round" fill="none" /><!-- Expressive Snowman Face (looking gently toward page center) --><circle cx="143" cy="72" r="2.5" fill="#0F172A" /><circle cx="158" cy="72" r="2.5" fill="#0F172A" /><circle cx="143.8" cy="71.2" r="0.8" fill="#FFFFFF" /><circle cx="158.8" cy="71.2" r="0.8" fill="#FFFFFF" /><!-- Rosy Cheeks --><ellipse cx="137.5" cy="78" rx="3.8" ry="2.2" fill="#FDA4AF" opacity="0.7" /><ellipse cx="163.5" cy="78" rx="3.8" ry="2.2" fill="#FDA4AF" opacity="0.7" /><!-- Carrot Nose --><path d="M150 75 L134 79 L150 82 Z" fill="#F97316" stroke="#C2410C" stroke-width="0.7" stroke-linejoin="round" /><!-- Cheerful Dotted Coal Smile --><circle cx="142" cy="84" r="1.4" fill="#1E293B" /><circle cx="146" cy="86.5" r="1.4" fill="#1E293B" /><circle cx="151" cy="87.2" r="1.4" fill="#1E293B" /><circle cx="156" cy="86.2" r="1.4" fill="#1E293B" /><circle cx="160" cy="83.8" r="1.4" fill="#1E293B" /><!-- Classic Top Hat with Crimson Band & Holly Sprig --><g transform="translate(154, 54) rotate(8)"><ellipse cx="0" cy="4" rx="24" ry="5" fill="#0F172A" /><path d="M-15 3 L-13 -22 C-12 -25 12 -25 13 -22 L15 3 Z" fill="url(#xmas-br-hat)" /><path d="M-14.5 -2 Q0 2 14.5 -2 L14 -8 Q0 -4 -14 -8 Z" fill="#DC2626" /><!-- Holly Leaf & Berries on Hat --><path d="M4 -6 C10 -12 16 -10 14 -4 C10 -3 6 -3 4 -6 Z" fill="#16A34A" /><circle cx="5" cy="-5" r="2.3" fill="#EF4444" /><circle cx="8.5" cy="-3.5" r="2.1" fill="#DC2626" /></g></g><!-- Twinkling Snow Stars --><path d="M74 128 L76 123 L78 128 L83 130 L78 132 L76 137 L74 132 L69 130 Z" fill="#FDE047" class="xmas-fx-sparkle-1" /><path d="M196 66 L197.5 62 L199 66 L203 67.5 L199 69 L197.5 73 L196 69 L192 67.5 Z" fill="#FCA5A5" class="xmas-fx-sparkle-2" /></g></svg>`;

  /* ==========================================================================
   * 3. BIẾN TRẠNG THÁI NỘI BỘ
   * ========================================================================== */
  var state = {
    mounted: false,
    running: false,
    rootEl: null,
    styleEl: null,
    canvasEl: null,
    ctx: null,
    santaTrackEl: null,
    cornerEls: { tl: null, bl: null, br: null },
    width: 0,
    height: 0,
    dpr: 1,
    flakes: [],
    spriteCache: {},
    rafId: null,
    lastTime: 0,
    elapsed: 0,
    santaActive: false,
    santaFlightStart: 0,
    santaNextTimer: null,
    santaStartX: -520,
    santaEndX: 1920,
    santaWidth: 420
  };

  /* ==========================================================================
   * 4. HÀM TIỆN ÍCH & TỐI ƯU HIỆU SUẤT (SPRITE CACHE)
   * ========================================================================== */
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function hexToRgb(hex) {
    var clean = String(hex || '#DC2626').replace('#', '').trim();
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var num = parseInt(clean, 16);
    if (isNaN(num)) return { r: 220, g: 38, b: 38 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function buildSpriteCache() {
    state.spriteCache = {};
    var colors = Array.isArray(config.snowColors) && config.snowColors.length
      ? config.snowColors
      : DEFAULT_CONFIG.snowColors;

    for (var i = 0; i < colors.length; i++) {
      var color = colors[i];
      if (state.spriteCache[color]) continue;
      var rgb = hexToRgb(color);

      // Sprite 1: Hạt tuyết tròn mềm phát sáng nhẹ (tạo chiều sâu 3D)
      var orbCanvas = document.createElement('canvas');
      var orbSize = 48;
      orbCanvas.width = orbSize;
      orbCanvas.height = orbSize;
      var oCtx = orbCanvas.getContext('2d');
      var half = orbSize / 2;
      var grad = oCtx.createRadialGradient(half, half, 1, half, half, half - 2);
      grad.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',1)');
      grad.addColorStop(0.55, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.85)');
      grad.addColorStop(0.85, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.25)');
      grad.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0)');
      oCtx.fillStyle = grad;
      oCtx.beginPath();
      oCtx.arc(half, half, half - 2, 0, Math.PI * 2);
      oCtx.fill();

      // Sprite 2: Bông tuyết tinh thể 6 cánh sắc nét
      var starCanvas = document.createElement('canvas');
      var starSize = 64;
      starCanvas.width = starSize;
      starCanvas.height = starSize;
      var sCtx = starCanvas.getContext('2d');
      var c = starSize / 2;
      sCtx.save();
      sCtx.translate(c, c);
      sCtx.strokeStyle = 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.95)';
      sCtx.fillStyle = 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.95)';
      sCtx.lineCap = 'round';
      sCtx.lineWidth = 2.6;
      var arm = 22;
      for (var b = 0; b < 6; b++) {
        sCtx.save();
        sCtx.rotate((Math.PI / 3) * b);
        sCtx.beginPath();
        sCtx.moveTo(0, 0);
        sCtx.lineTo(0, -arm);
        sCtx.stroke();
        // Nhánh phụ bông tuyết
        sCtx.lineWidth = 1.9;
        sCtx.beginPath();
        sCtx.moveTo(0, -arm * 0.56);
        sCtx.lineTo(-5.5, -arm * 0.78);
        sCtx.moveTo(0, -arm * 0.56);
        sCtx.lineTo(5.5, -arm * 0.78);
        sCtx.stroke();
        sCtx.restore();
      }
      sCtx.beginPath();
      sCtx.arc(0, 0, 3.2, 0, Math.PI * 2);
      sCtx.fill();
      sCtx.restore();

      state.spriteCache[color] = { orb: orbCanvas, star: starCanvas };
    }
  }

  function getResponsiveFlakeCount() {
    var base = Math.max(10, Math.min(260, Number(config.snowDensity) || 95));
    var w = window.innerWidth || 1280;
    if (w < 640) return Math.round(base * 0.45);
    if (w < 1024) return Math.round(base * 0.72);
    return base;
  }

  function createFlake(initialSpawn) {
    var colors = Array.isArray(config.snowColors) && config.snowColors.length
      ? config.snowColors
      : DEFAULT_CONFIG.snowColors;
    var minS = Math.max(1, Number(config.snowMinSize) || 2.5);
    var maxS = Math.max(minS + 1, Number(config.snowMaxSize) || 9.5);

    // Chiều sâu 3D: 0.35 (xa) -> 1.0 (gần)
    var depth = Math.pow(Math.random(), 1.35);
    var radius = minS + depth * (maxS - minS);
    var color = colors[Math.floor(Math.random() * colors.length)];
    var isCrystal = depth > 0.58 && Math.random() < 0.42;

    return {
      x: Math.random() * state.width,
      y: initialSpawn ? Math.random() * state.height : -radius * 3 - Math.random() * 40,
      radius: radius,
      depth: depth,
      color: color,
      isCrystal: isCrystal,
      opacity: 0.38 + depth * 0.58,
      vy: (0.45 + depth * 1.45) * 42,
      swayAmp: rand(10, 34) * (0.4 + depth * 0.8),
      swayFreq: rand(0.45, 1.35),
      phase: rand(0, Math.PI * 2),
      angle: rand(0, Math.PI * 2),
      spin: rand(-1.1, 1.1)
    };
  }

  function initFlakes() {
    var count = getResponsiveFlakeCount();
    state.flakes = [];
    for (var i = 0; i < count; i++) {
      state.flakes.push(createFlake(true));
    }
  }

  function resizeCanvas() {
    if (!state.canvasEl || !state.ctx) return;
    state.width = window.innerWidth || document.documentElement.clientWidth || 1280;
    state.height = window.innerHeight || document.documentElement.clientHeight || 720;
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    state.canvasEl.width = Math.round(state.width * state.dpr);
    state.canvasEl.height = Math.round(state.height * state.dpr);
    state.ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    // Đồng bộ mật độ hạt tuyết khi xoay màn hình / thay đổi kích thước
    var targetCount = getResponsiveFlakeCount();
    while (state.flakes.length < targetCount) {
      state.flakes.push(createFlake(true));
    }
    if (state.flakes.length > targetCount) {
      state.flakes.length = targetCount;
    }

    updateSantaDimensions();
    updateCornersLayout();
  }

  /* ==========================================================================
   * 5. ĐIỀU KHIỂN 3 HÌNH TRANG TRÍ GÓC & ÔNG GIÀ NOEL BAY NGANG MÀN HÌNH
   * ========================================================================== */
  function updateCornersLayout() {
    if (!state.rootEl) return;
    if (config.hideCornersOnMobile) {
      state.rootEl.classList.add('xmas-fx-hide-corners-mobile');
    } else {
      state.rootEl.classList.remove('xmas-fx-hide-corners-mobile');
    }

    var w = window.innerWidth || 1280;
    var responsiveFactor = w < 640 ? 0.56 : w < 1024 ? 0.78 : 1;
    var scale = Math.max(0.5, Math.min(1.6, Number(config.cornerScale) || 1)) * responsiveFactor;

    var tlEl = state.cornerEls.tl;
    var blEl = state.cornerEls.bl;
    var brEl = state.cornerEls.br;

    if (tlEl) {
      tlEl.style.display = config.enableCorners && config.cornerTopLeft ? 'block' : 'none';
      tlEl.style.width = Math.round(176 * scale) + 'px';
    }
    if (blEl) {
      blEl.style.display = config.enableCorners && config.cornerBottomLeft ? 'block' : 'none';
      blEl.style.width = Math.round(168 * scale) + 'px';
    }
    if (brEl) {
      brEl.style.display = config.enableCorners && config.cornerBottomRight ? 'block' : 'none';
      brEl.style.width = Math.round(172 * scale) + 'px';
    }
  }
  function updateSantaDimensions() {
    if (!state.santaTrackEl) return;
    var w = window.innerWidth || 1280;
    var responsiveBase = w < 640 ? 235 : w < 1024 ? 320 : 410;
    var scale = Math.max(0.4, Math.min(1.8, Number(config.santaScale) || 1));
    state.santaWidth = Math.round(responsiveBase * scale);
    state.santaTrackEl.style.width = state.santaWidth + 'px';
  }

  function clearSantaTimer() {
    if (state.santaNextTimer) {
      clearTimeout(state.santaNextTimer);
      state.santaNextTimer = null;
    }
  }

  function scheduleNextSanta(delaySeconds) {
    clearSantaTimer();
    if (!config.enableSanta || !state.running) return;
    var waitMs = Math.max(1500, (delaySeconds != null ? delaySeconds : Number(config.santaInterval) || 18) * 1000);
    state.santaNextTimer = setTimeout(function () {
      launchSanta();
    }, waitMs);
  }

  function launchSanta() {
    if (!config.enableSanta || !state.running || !state.santaTrackEl) return;
    clearSantaTimer();
    updateSantaDimensions();

    var topMin = Math.max(2, Math.min(65, Number(config.santaTopMin) || 10));
    var topMax = Math.max(topMin + 2, Math.min(80, Number(config.santaTopMax) || 32));
    var randomTop = rand(topMin, topMax);

    state.santaTrackEl.style.top = randomTop.toFixed(1) + '%';
    state.santaStartX = -(state.santaWidth + 60);
    state.santaEndX = (window.innerWidth || 1280) + 80;
    state.santaFlightStart = performance.now();
    state.santaActive = true;
    state.santaTrackEl.style.opacity = '1';
  }

  function updateSantaFlight(now) {
    if (!state.santaActive || !state.santaTrackEl) return;
    var durationMs = Math.max(4000, (Number(config.santaDuration) || 13) * 1000);
    var progress = (now - state.santaFlightStart) / durationMs;

    if (progress >= 1) {
      state.santaActive = false;
      state.santaTrackEl.style.opacity = '0';
      state.santaTrackEl.style.transform = 'translate3d(' + state.santaStartX + 'px, 0, 0)';
      scheduleNextSanta();
      return;
    }

    // Chuyển động ngang mượt mà + đường bay lượn sóng nhẹ tự nhiên
    var currentX = state.santaStartX + (state.santaEndX - state.santaStartX) * progress;
    var arcY = Math.sin(progress * Math.PI * 2.5) * 18 - Math.sin(progress * Math.PI) * 16;
    state.santaTrackEl.style.transform =
      'translate3d(' + currentX.toFixed(2) + 'px, ' + arcY.toFixed(2) + 'px, 0)';
  }

  /* ==========================================================================
   * 6. VÒNG LẶP RENDER 60FPS (TUYẾT ĐỎ 3D + ÔNG GIÀ NOEL)
   * ========================================================================== */
  function tick(now) {
    if (!state.running) return;
    state.rafId = window.requestAnimationFrame(tick);

    if (!state.lastTime) state.lastTime = now;
    var dt = Math.min((now - state.lastTime) / 1000, 0.05);
    state.lastTime = now;
    state.elapsed += dt;

    // 1. Vẽ hiệu ứng tuyết rơi màu đỏ
    if (state.ctx && state.canvasEl) {
      state.ctx.clearRect(0, 0, state.width, state.height);

      if (config.enableSnow) {
        var speedFactor = Math.max(0.2, Math.min(3.5, Number(config.snowSpeed) || 1));
        var windStrength = Math.max(0, Math.min(4, Number(config.snowWind) || 0.75));
        var globalWind =
          (Math.sin(state.elapsed * 0.28) * 24 + Math.cos(state.elapsed * 0.13) * 14) *
          windStrength;

        for (var i = 0; i < state.flakes.length; i++) {
          var f = state.flakes[i];
          f.y += f.vy * speedFactor * dt;
          var swayVx = Math.cos(state.elapsed * f.swayFreq + f.phase) * f.swayAmp;
          f.x += (globalWind * (0.45 + f.depth * 0.75) + swayVx) * dt;
          if (f.isCrystal) {
            f.angle += f.spin * dt;
          }

          // Tự động xuất hiện lại sau khi rơi qua cạnh dưới màn hình
          if (f.y > state.height + f.radius * 3) {
            var respawned = createFlake(false);
            state.flakes[i] = respawned;
            f = respawned;
          }
          if (f.x > state.width + f.radius * 3) {
            f.x = -f.radius * 3;
          } else if (f.x < -f.radius * 3) {
            f.x = state.width + f.radius * 3;
          }

          var sprites = state.spriteCache[f.color];
          if (!sprites) continue;
          var drawSize = f.radius * (f.isCrystal ? 2.5 : 2.2);

          state.ctx.globalAlpha = f.opacity;
          if (f.isCrystal) {
            state.ctx.save();
            state.ctx.translate(f.x, f.y);
            state.ctx.rotate(f.angle);
            state.ctx.drawImage(sprites.star, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
            state.ctx.restore();
          } else {
            state.ctx.drawImage(
              sprites.orb,
              f.x - drawSize / 2,
              f.y - drawSize / 2,
              drawSize,
              drawSize
            );
          }
        }
        state.ctx.globalAlpha = 1;
      }
    }

    // 2. Cập nhật vị trí bay của Ông già Noel
    if (config.enableSanta) {
      updateSantaFlight(now);
    }
  }

  /* ==========================================================================
   * 7. KHỞI TẠO DOM, SỰ KIỆN & PUBLIC API
   * ========================================================================== */
  function handleVisibilityChange() {
    if (document.hidden) {
      if (state.rafId) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = null;
      }
      clearSantaTimer();
    } else if (state.running) {
      state.lastTime = performance.now();
      if (!state.rafId) {
        state.rafId = window.requestAnimationFrame(tick);
      }
      if (config.enableSanta && !state.santaActive) {
        scheduleNextSanta();
      }
    }
  }

  var resizeTimer = null;
  function handleResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resizeCanvas, 120);
  }

  function mount() {
    if (state.mounted) return;
    if (!document.body) return;

    // 1. Tiêm CSS đã đóng gói với tiền tố xmas-fx- (không xung đột giao diện có sẵn)
    var styleEl = document.createElement('style');
    styleEl.id = 'xmas-fx-styles';
    styleEl.textContent = SCOPED_CSS;
    (document.head || document.documentElement).appendChild(styleEl);
    state.styleEl = styleEl;

    // 2. Tạo container phủ toàn màn hình với pointer-events: none
    var rootEl = document.createElement('div');
    rootEl.id = 'xmas-fx-root';
    rootEl.setAttribute('aria-hidden', 'true');
    rootEl.style.zIndex = String(config.zIndex || DEFAULT_CONFIG.zIndex);

    // 3. Tạo Canvas hiệu ứng tuyết rơi đỏ 3D
    var canvasEl = document.createElement('canvas');
    canvasEl.id = 'xmas-fx-snow-canvas';
    rootEl.appendChild(canvasEl);

    // 4. Tạo 3 hình trang trí cố định ở 3 góc màn hình (trên trái, dưới trái, dưới phải)
    var tlEl = document.createElement('div');
    tlEl.className = 'xmas-fx-corner xmas-fx-corner-tl';
    tlEl.innerHTML = CORNER_TL_SVG;
    rootEl.appendChild(tlEl);

    var blEl = document.createElement('div');
    blEl.className = 'xmas-fx-corner xmas-fx-corner-bl';
    blEl.innerHTML = CORNER_BL_SVG;
    rootEl.appendChild(blEl);

    var brEl = document.createElement('div');
    brEl.className = 'xmas-fx-corner xmas-fx-corner-br';
    brEl.innerHTML = CORNER_BR_SVG;
    rootEl.appendChild(brEl);

    // 5. Tạo lớp Ông già Noel cưỡi xe tuần lộc bay ngang
    var santaTrack = document.createElement('div');
    santaTrack.className = 'xmas-fx-santa-track';
    var santaBob = document.createElement('div');
    santaBob.className = 'xmas-fx-santa-bob';
    santaBob.innerHTML = SANTA_SVG;
    santaTrack.appendChild(santaBob);
    rootEl.appendChild(santaTrack);

    document.body.appendChild(rootEl);

    state.rootEl = rootEl;
    state.canvasEl = canvasEl;
    state.ctx = canvasEl.getContext('2d');
    state.santaTrackEl = santaTrack;
    state.cornerEls = { tl: tlEl, bl: blEl, br: brEl };
    state.mounted = true;

    buildSpriteCache();
    resizeCanvas();
    initFlakes();

    window.addEventListener('resize', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    start();
    // Cho Ông già Noel xuất hiện lần đầu nhanh sau 1.8 giây để gây ấn tượng ngay
    if (config.enableSanta) {
      scheduleNextSanta(1.8);
    }
  }

  function start() {
    if (!state.mounted) {
      mount();
      return;
    }
    if (state.running) return;
    state.running = true;
    state.lastTime = performance.now();
    if (state.rootEl) state.rootEl.style.display = 'block';
    state.rafId = window.requestAnimationFrame(tick);
    if (config.enableSanta && !state.santaActive) {
      scheduleNextSanta();
    }
  }

  function stop() {
    state.running = false;
    if (state.rafId) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    clearSantaTimer();
    if (state.rootEl) state.rootEl.style.display = 'none';
  }

  function updateConfig(partial) {
    if (!partial || typeof partial !== 'object') return;
    var prevColors = JSON.stringify(config.snowColors);
    var prevDensity = config.snowDensity;
    var prevMin = config.snowMinSize;
    var prevMax = config.snowMaxSize;
    var prevEnableSanta = config.enableSanta;

    config = Object.assign({}, config, partial);

    if (state.rootEl && partial.zIndex != null) {
      state.rootEl.style.zIndex = String(config.zIndex);
    }
    if (JSON.stringify(config.snowColors) !== prevColors) {
      buildSpriteCache();
      initFlakes();
    } else if (
      config.snowDensity !== prevDensity ||
      config.snowMinSize !== prevMin ||
      config.snowMaxSize !== prevMax
    ) {
      initFlakes();
    }

    updateSantaDimensions();
    updateCornersLayout();

    if (!config.enableSanta) {
      clearSantaTimer();
      state.santaActive = false;
      if (state.santaTrackEl) {
        state.santaTrackEl.style.opacity = '0';
      }
    } else if (!prevEnableSanta && state.running) {
      scheduleNextSanta(1.2);
    }
  }

  function destroy() {
    stop();
    window.removeEventListener('resize', handleResize);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    if (state.rootEl && state.rootEl.parentNode) {
      state.rootEl.parentNode.removeChild(state.rootEl);
    }
    if (state.styleEl && state.styleEl.parentNode) {
      state.styleEl.parentNode.removeChild(state.styleEl);
    }
    state.mounted = false;
    window.__XMAS_FX_INITIALIZED__ = false;
  }

  // Xuất API toàn cục để website có thể điều khiển linh hoạt bằng JavaScript
  window.ChristmasEffects = {
    start: start,
    stop: stop,
    destroy: destroy,
    triggerSanta: launchSanta,
    updateConfig: updateConfig,
    getConfig: function () {
      return Object.assign({}, config);
    }
  };

  // Tự động chạy sau khi trang web tải xong cấu trúc DOM
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})(window, document);
