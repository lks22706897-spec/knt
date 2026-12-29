# 골프 스윙 3D 비교

스윙 영상을 고르면 브라우저 안에서 자세와 클럽을 찾아 3D로 바꾸고, 두 스윙을 나란히 또는 겹쳐서 비교하는 웹 화면입니다. 영상은 기기 밖으로 보내지 않습니다.

| 파일 | 하는 일 |
|---|---|
| `app.js`, `viewer.js`, `people.js`, `clubmesh.js` | 보기 화면, 사람·클럽 그리기 |
| `metrics.js` | 각도·높이·구간 시간 계산 |
| `tempo.js` | 두 스윙의 템포 비교: 시간 막대, 클럽 빠르기 그래프, 비슷함 기준 |
| `add.js`, `store.js` | 영상 추가 순서, 브라우저 저장 |
| `analyse.js`, `fuse.js`, `club.js`, `track.js`, `tip.js` | 영상에서 몸·클럽·공·화면 흔들림을 자동으로 찾기 |
| `solver.js`, `worker.js`, `model.js` | 3D 골격 맞추기 |
| `bytes.js` | 텍스트(base64)로 둔 이진 자료 풀기 |

## 이 저장소에 없는 파일

저장소가 공개라서 개인 영상에서 얻은 자료와 큰 외부 파일은 넣지 않았습니다. 실행하려면 같은 폴더에 있어야 합니다.

- `swing_a.json`, `swing_b.json`, `grips.json`: 기본 제공 스윙과 손 모양
- `body.txt`: 캐릭터 몸
- `pose_detector.txt`, `pose_landmarks_1.txt`, `pose_landmarks_2.txt`: MediaPipe `pose_landmarker_heavy.task` 안의 두 모델을 base64로 바꾼 것
- `vision_wasm_internal.js`, `vision_wasm_internal.wasm`: npm `@mediapipe/tasks-vision` 1.5.0
- `three.module.min.js`, `three.core.min.js`: `../viewer/`에 있는 파일과 같음

`vision_bundle.mjs`는 같은 npm 묶음의 파일에서 사용 통계 전송 부분만 뺀 것입니다(Apache License 2.0).
