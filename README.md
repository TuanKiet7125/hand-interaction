# Hand Interaction Lab

Dùng chính bàn tay trước webcam để **chọn, cầm, kéo, xoay, thả và ném** vật thể 3D — chạy hoàn toàn trong trình duyệt.

- Hand tracking: [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js) (21 landmark/tay, tối đa 2 tay)
- 3D: React Three Fiber + three.js
- Physics: Rapier (`@react-three/rapier`)
- Static site, không backend, deploy bằng GitHub Pages

<!-- Demo: thêm GIF/video vào docs/demo.gif rồi bỏ comment dòng dưới -->
<!-- ![Demo](docs/demo.gif) -->

## Quyền riêng tư

Video được xử lý cục bộ trên thiết bị; không được tải lên máy chủ. App không có backend, model và WASM runtime được phục vụ từ chính site (`public/models`, `public/mediapipe`), nên khi chạy không có request nào tới CDN bên ngoài. Camera chỉ bật khi người dùng bấm nút và được tắt (`track.stop()`) khi bấm Tắt, khi rời trang (`pagehide`) hoặc khi unmount.

## Cách dùng

| Thao tác | Kết quả |
|---|---|
| Đưa tay vào khung hình | Con trỏ = trung điểm ngón cái và ngón trỏ |
| Chụm ngón cái + ngón trỏ trên một vật | Cầm vật |
| Giữ chụm, di chuyển tay | Kéo vật trên mặt phẳng song song màn hình |
| Xoay cổ tay khi đang cầm | Xoay vật quanh trục nhìn |
| Mở ngón | Thả vật (vật lơ lửng tại chỗ, không trọng lực); vung tay rồi mở ngón để ném |
| Vuốt nhanh tay (không chụm) qua vật | Vật quay theo hướng vuốt, như gạt quả địa cầu |
| Bật chế độ **2 tay** | Mỗi tay có con trỏ riêng và cầm/kéo/ném/vuốt một vật độc lập |

### Điều khiển giao diện bằng tay (thay chuột)

| Cử chỉ | Kết quả |
|---|---|
| Chụm khi con trỏ tay ở trên một nút | Bấm nút |
| Giữ tay yên trên một nút ~1 giây (vòng tiến trình chạy) | Bấm nút |
| ✊ Nắm tay, giữ 1 giây | Reset vật thể |
| ✌ Giơ hai ngón, giữ 1 giây | Ẩn/hiện chữ |

Khi con trỏ tay nằm trên thanh nút, bảng trạng thái hoặc hộp hướng dẫn, cảnh 3D phía sau bỏ qua tay đó nên không vô tình cầm vật. Logic nằm trong [AirCursorLayer.tsx](src/components/AirCursorLayer.tsx); nhận dạng tư thế tay tĩnh ở `classifyGesture` trong [gestures.ts](src/features/hand-tracking/gestures.ts).
| Không có camera | Dùng chuột/cảm ứng: nhấn giữ = chụm |
| Nút **Ẩn chữ** hoặc phím **H** | Ẩn/hiện tiêu đề, bảng trạng thái và dòng bảo mật (được nhớ lại lần sau) |

## Chạy local

```bash
npm install
npm run dev        # http://localhost:5173 (camera chạy được trên localhost)
npm run build      # typecheck + build vào dist/
npm run preview    # xem bản build tại http://localhost:4173/hand-interaction/
```

Cần Node 20+ (đã kiểm tra với Node 24).

## Deploy lên GitHub Pages

1. Push repo lên GitHub, branch `main`.
2. **Settings → Pages → Source: GitHub Actions**.
3. Workflow [.github/workflows/deploy.yml](.github/workflows/deploy.yml) chạy `npm ci` → `npm run build` → deploy `dist/`.

`base` của Vite lấy từ biến `BASE_PATH`; workflow tự đặt `/<tên-repo>/`, hoặc `/` nếu repo là `<username>.github.io`. Mọi đường dẫn asset/model dùng `import.meta.env.BASE_URL`, nên app chạy đúng dưới subpath. GitHub Pages phục vụ qua HTTPS, đủ điều kiện để trình duyệt cho dùng camera.

## Kiến trúc

```text
getUserMedia() ─► <video> (object-fit: cover, mirror bằng CSS với camera trước)
  └─► useHandTracking: requestAnimationFrame → HandLandmarker.detectForVideo()
        └─► gestures: pinch ratio (chuẩn hoá theo kích cỡ bàn tay) + hysteresis
              └─► liveHand (object mutable, không phải React state)
                    ├─► LandmarkOverlay (canvas 2D, skeleton debug)
                    └─► useGrabInteraction (useFrame trong <Physics>)
                          raycast → grab → kinematic body → release + vận tốc ném
zustand store: trạng thái camera/model, hover/grab, FPS — chỉ cập nhật khi thay đổi
```

Dữ liệu tay ở tần số khung hình được giữ ngoài React để tránh re-render 30–60 lần/giây; React chỉ nhận bản tóm tắt 4 lần/giây cho panel trạng thái.

### Cấu trúc thư mục

```text
src/
├─ app/                     App.tsx (layout, pointer fallback), App.module.css
├─ components/              CameraFeed, LandmarkOverlay, Controls, StatusPanel, Instructions
├─ features/hand-tracking/  handLandmarker (load model), useCamera, useHandTracking,
│                           gestures (pinch), smoothing (EMA thích ứng), types
├─ features/interaction/    InteractionController, useGrabInteraction (state machine),
│                           coordinateMapping (video → màn hình → NDC), interactionTypes
├─ scene/                   Scene, DraggableObject, Ground (sàn + tường theo viewport),
│                           HandCursor, SceneLights, bounds
├─ store/                   interactionStore (zustand + liveHand/livePointer)
└─ lib/                     math, support (WebGL / camera detection)
```

### Những điểm chính

- **Ánh xạ toạ độ**: landmark ở toạ độ khung video gốc. [coordinateMapping.ts](src/features/interaction/coordinateMapping.ts) tái hiện đúng `object-fit: cover` và phép mirror của CSS, rồi chuyển sang NDC cho `Raycaster`. Overlay 2D và con trỏ 3D dùng cùng một phép biến đổi nên luôn khớp với hình camera.
- **Pinch**: khoảng cách ngón cái–ngón trỏ chia cho khoảng cách cổ tay → khớp giữa ngón giữa, nên ngưỡng ổn định ở gần lẫn xa camera. Hysteresis: bắt đầu `< 0.30`, giữ tới khi `> 0.48` ([gestures.ts](src/features/hand-tracking/gestures.ts)).
- **State machine** `NO_HAND → TRACKING → GRABBING` trong [useGrabInteraction.ts](src/features/interaction/useGrabInteraction.ts), chạy riêng cho từng tay (agent). Mỗi frame, tay được ghép với agent dùng lần trước theo nhãn trái/phải và vị trí con trỏ gần nhất, nên hai tay không đổi vật cho nhau; một vật chỉ được một tay cầm; khi cầm body chuyển sang `KinematicPositionBased` và đi theo giao điểm của tia với mặt phẳng hướng camera tại độ sâu lúc nhặt; khi thả chuyển lại `Dynamic` với vận tốc tính từ 120 ms mẫu gần nhất (giới hạn 14 m/s). Mất tay quá 300 ms thì thả an toàn.
- **Chọn vật**: raycast trúng mesh trước; nếu không trúng thì chọn vật gần con trỏ nhất trên màn hình (bán kính 0.16 NDC) để dễ cầm bằng tay.
- **Hiệu năng**: video 640×480, 30 fps; chỉ detect khi có frame video mới; nếu inference trung bình > 45 ms thì detect cách một frame. GPU delegate, tự lùi về CPU nếu lỗi. Bundle three/rapier được lazy-load sau khi UI hiển thị.
- **Fallback**: không có WebGL → màn hình giải thích; không có camera / không phải HTTPS / bị từ chối quyền → thông báo rõ và vẫn chơi được bằng chuột/cảm ứng.

## Tinh chỉnh

| Hằng số | File | Ý nghĩa |
|---|---|---|
| `PINCH_START_RATIO`, `PINCH_END_RATIO` | `gestures.ts` | Độ nhạy chụm |
| `PointSmoother(minAlpha, maxAlpha)` | `smoothing.ts` | Chống rung vs độ trễ con trỏ |
| `THROW_MULTIPLIER`, `MAX_THROW_SPEED` | `useGrabInteraction.ts` | Lực ném |
| `PICK_RADIUS` | `useGrabInteraction.ts` | Độ "dễ" cầm vật khi không trỏ trúng |
| `LOST_HAND_RELEASE_MS` | `useGrabInteraction.ts` | Thời gian giữ vật khi mất tay |

## Hướng phát triển

- Hai tay cùng cầm một vật để xoay/scale.
- Gesture Recognizer cho menu không chạm (Open_Palm → reset, Victory → đổi scene…).
- Nhiều preset scene, âm thanh/haptic, lưu tuỳ chọn vào `localStorage`.
