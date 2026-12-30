# Zombie Test

브라우저에서 실행하는 Zombie 게임 테스트 프로젝트.

- 플레이: https://xcliming-svg.github.io/zombie-test/
- 로컬 실행: 저장소 루트에서 `python -m http.server 8000` 실행 후 `http://localhost:8000` 접속.
- 검증: Node.js 18 이상에서 `node --test *.test.cjs` 실행 (외부 패키지 불필요).

## 조작

방향키 또는 WASD로 이동하고 마우스 좌클릭으로 이동할 위치를 지정합니다. 축구공 또는 유리병은 가까이에서 마우스 우클릭 또는 Space로 찹니다. 우상단 메뉴에서 스테이지와 도로 크기를 선택할 수 있습니다.

## 파일 구성

- `index.html` 및 루트 JavaScript 파일: 실행에 필요한 게임 및 미리 생성된 래스터 에셋.
- `docs/fusion-pixel-font/ko.woff2`: 게임 HUD용 Fusion Pixel Font와 라이선스.
- `*.test.cjs`: 기존 테스트.
- `*.mjs`, `*.py`: 에셋 생성용 원본 스크립트. 재생성하려면 별도로 원래 작업 폴더의 에셋 ZIP 및 Pixelfx 소스가 필요합니다. 웹 실행에는 필요하지 않습니다.

원본 에셋 팩 ZIP, Pixelfx 작업 폴더 및 다른 언어 폰트는 포함하지 않습니다. 출처 정보는 [ASSET_CREDITS.md](ASSET_CREDITS.md)를 참고하세요.
