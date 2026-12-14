# Chrome Web Store 多语种商品详情文案包（`v0.1.12`）

在 `0.1.11` 审核通过并上传 `juxta-0.1.12-chrome.zip` 后，Chrome Web Store 后台「商品详情 → 添加语言」将自动识别包内的 7 种语言（`en`、`zh_CN`、`zh_TW`、`ja`、`ko`、`es`、`pt_BR`）。下方为新增 5 种语言的合规商店详细说明（零品牌名堆砌、功能客观清晰），可直接粘贴保存。

---

## 1. 繁體中文（`zh_TW`）

```text
Juxta · 隨心譯是一款開源、零帳號、重隱私的雙語閱讀與翻譯擴充功能，內建免費翻譯開箱即用，支援網頁雙語對照、arXiv 論文閱讀與圖表 AI 解讀、原位 PDF 翻譯以及 YouTube / Netflix 雙語字幕。

網頁雙語閱讀與劃詞解析
• 段落下方串流呈現雙語譯文，也可一鍵切換為純譯文精讀模式。
• 智慧保留程式碼區塊、行內程式碼、數學公式與可點擊連結，深度適配技術文件、學術部落格、長文貼文與現代控制台介面，不破壞原網頁排版。
• 劃詞即彈出「譯文 / 語境解釋」可拖曳卡片；按住 Option/Alt 懸停即可單段速譯；在輸入框中按 Option/Alt + T 快速翻譯草稿。
• 支援 12 種目標語言（繁/簡體中文、英語、日語、韓語、西語、法語、德語、巴西葡語、俄語、義大利語、阿拉伯語），依瀏覽器語言自動初始化，並支援單一網站「總是翻譯 / 永不翻譯」規則。

論文閱讀 Hook 與多模態圖表 AI 讀圖
• 開啟 arXiv HTML 論文自動掛載清淡內聯按鈕，一鍵「總結本節」「解讀表格」「論文速覽」「解讀定理/演算法」，精準還原 LaTeX 公式與 Markdown 表格。
• 懸停網頁大圖或論文架構圖，點擊「讀圖」即可由自有視覺大模型產生「圖解摘要 + 圖內文字翻譯」雙分頁浮窗。
• 支援自訂站點閱讀 Hook 規則，並提供依網域白名單開啟的油猴腳本安全橋接（金鑰永不暴露給網頁）。

原位雙語 PDF 閱讀器（支援本機與線上）
• 直接將瀏覽器開啟的本機 file:// PDF 或線上 PDF 切入原位雙頁對照閱讀器。
• 保留原稿版式、公式與圖表，支援一鍵 Figure 讀圖與手動框選截圖解讀，支援純譯文頁、單欄精讀與雙語 Markdown 匯出。
• 適用於含可擷取文字的 PDF，純掃描影像型 PDF 可能無法擷取正文。

YouTube / Netflix 雙語字幕
• 自動複用影片既有字幕軌道呈現雙語字幕，無需額外抓取請求。
• 提供可搜尋、點擊跳轉播放進度的雙語字幕側欄，支援大模型校正無標點自動字幕斷句與一鍵匯出 SRT。
• 依賴影片原有字幕軌道，不提供音訊語音轉寫。

自由切換引擎與本機隱私保護
• 內建免費機器翻譯與瀏覽器端離線翻譯，無需註冊登入即可使用。
• 也支援自帶任意相容大模型 API Key 或連線本機部署的模型服務，並可為讀圖任務單獨指定視覺模型。
• 無自建後端、無廣告、無行為追蹤；設定、快取與 API 金鑰僅儲存在本機瀏覽器，僅於翻譯時傳送至你所選擇的翻譯服務商。

完全免費開源（MIT 授權），無會員牆、無訂閱限制。
```

---

## 2. 日本語（`ja`）

```text
Juxta は、アカウント登録やサブスクリプション不要で使えるオープンソースのバイリンガル翻訳・論文精読拡張機能です。Webページ、arXiv 論文、PDF、YouTube・Netflix の二言語字幕を 1 つで快適に読めます。

Web ページの対訳翻訳と日常操作
• 各段落の下に訳文をストリーミング表示し、ワンクリックで訳文のみ表示にも切り替え可能。
• コードブロック、インラインコード、数式、リンクやモダンなグリッド/ダッシュボードのレイアウトを崩さずに翻訳します。
• テキスト選択で即座に翻訳・文脈解説カードを表示（ドラッグ・リサイズ・ピン留め対応）。Alt/Option キーを押しながらホバーで段落単位の翻訳、入力欄で Alt/Option + T で下書き翻訳が可能です。
• 12 の翻訳先言語（日本語、英語、簡体字/繁体字中国語、韓国語、スペイン語、フランス語、ドイツ語、ブラジルポルトガル語、ロシア語、イタリア語、アラビア語）に対応し、ブラウザ言語から自動設定されます。

arXiv 論文リーディングフックと図表 AI 解説
• arXiv HTML 論文を開くと、セクション要約・表の Markdown 解析・論文概要・定理/アルゴリズム解説の軽量ボタンを自動表示。
• 論文のアーキテクチャ図や大きな図表にカーソルを合わせるだけで、自身のマルチモーダル視覚モデルによる「図解要約」と「図中ラベル翻訳」を 2 タブで表示します。
• 任意サイト向けのカスタムフック設定や、ドメイン許可制のユーザースクリプト安全ブリッジにも対応。

インプレース対訳 PDF リーダー（ローカル・オンライン対応）
• ローカルの file:// PDF やオンライン PDF をそのまま見開き対訳表示。
• 元のレイアウト・数式・図表を保ったまま翻訳し、Figure 解説、範囲選択による図表解析、Markdown エクスポートに対応します（テキスト抽出可能な PDF 向け）。

YouTube・Netflix の二言語字幕
• プレーヤーが読み込んだ既存字幕トラックをそのまま再利用し、追加リクエストなしで二言語字幕を表示。
• 検索・クリック移動できる字幕サイドバー、自動字幕の文区切り補正、SRT エクスポートを搭載（音声文字起こしは行いません）。

柔軟なエンジン選択とプライバシー重視
• 無料の内蔵機械翻訳や Chrome オンデバイス翻訳で今すぐ開始でき、互換 AI API キーやローカルモデルサーバー（BYOK）も自由に設定可能。
• 開発者サーバーなし・広告なし・テレメトリなし。設定・キャッシュ・API キーはブラウザ内にローカル保存され、設定したプロバイダーにのみ送信されます。

完全無料・オープンソース（MIT ライセンス）。
```

---

## 3. 한국어（`ko`）

```text
Juxta는 로그인이나 구독 없이 바로 사용할 수 있는 오픈소스 이중언어 번역 및 AI 논문 읽기 확장 프로그램입니다. 웹페이지, arXiv 논문, PDF, YouTube 및 Netflix 이중 자막을 깔끔하게 읽을 수 있습니다.

웹페이지 이중언어 번역 및 간편 상호작용
• 문단 바로 아래에 번역문을 스트리밍으로 표시하며, 번역문만 보기 모드로 원클릭 전환할 수 있습니다.
• 코드 블록, 인라인 코드, 수식, 링크 및 복잡한 그리드/대시보드 레이아웃을 깨뜨리지 않고 자연스럽게 유지합니다.
• 텍스트를 드래그하면 번역 및 문맥 AI 해설 카드가 즉시 표시됩니다(이동·크기 조절·고정 지원). Alt/Option 키를 누른 채 호버하면 문단 단위 번역, 입력창에서 Alt/Option + T로 초안 바로 번역이 가능합니다.
• 한국어, 영어, 중국어(간체/번체), 일본어, 스페인어, 프랑스어, 독일어, 포르투갈어(브라질), 러시아어, 이탈리아어, 아랍어 등 12개 대상 언어를 지원하며 브라우저 언어에 맞춰 자동 설정됩니다.

arXiv 논문 읽기 훅 및 멀티모달 도표 AI 해설
• arXiv HTML 논문에서 섹션 요약, 표 Markdown 분석, 논문 핵심 요약, 정리/알고리즘 해설 버튼을 깔끔하게 제공합니다.
• 논문 아키텍처 그림이나 큰 다이어그램 위에 마우스를 올리면 멀티모달 비전 모델로 '핵심 요약'과 '그림 내 라벨 번역'을 두 개 탭으로 바로 확인할 수 있습니다.
• 사용자 지정 사이트 규칙 및 도메인 허용 목록 기반의 안전한 유저스크립트 브리지를 지원합니다.

원본 레이아웃 유지 이중언어 PDF 뷰어 (로컬 & 온라인)
• 브라우저에서 연 로컬 file:// PDF와 온라인 PDF를 원문·번역 나란히 비교해 읽을 수 있습니다.
• 원본 수식과 도표를 그대로 보존하며, 원클릭 Figure 해설, 영역 드래그 캡처 해설 및 Markdown 내보내기를 지원합니다(텍스트 추출 가능한 PDF 대상).

YouTube & Netflix 이중 자막
• 플레이어에 이미 로드된 기존 자막 트랙을 그대로 재사용하여 추가 요청 없이 이중 자막을 표시합니다.
• 검색 및 클릭 이동이 가능한 자막 사이드바, 자동 자막 문장 분할 보정, SRT 내보내기를 제공합니다(오디오 음성 인식은 수행하지 않습니다).

유연한 엔진 선택 및 철저한 개인정보 보호
• 내장 무료 기계 번역 및 Chrome 온디바이스 오프라인 번역으로 즉시 시작할 수 있으며, 호환 AI API 키나 로컬 모델 서버(BYOK)도 자유롭게 연결할 수 있습니다.
• 별도 백엔드, 광고, 텔레메트리 없음. 설정, 캐시 및 API 키는 기기 내 브라우저에만 보관되며 사용자가 설정한 제공업체로만 전송됩니다.

100% 무료 오픈소스 (MIT 라이선스).
```

---

## 4. Español（`es`）

```text
Juxta es una extensión de código abierto para leer páginas web, artículos de arXiv, PDF y subtítulos de YouTube y Netflix en dos idiomas, sin cuentas, sin muros de pago ni telemetría.

LECTURA BILINGÜE EN PÁGINAS WEB
• Muestra la traducción en tiempo real debajo de cada párrafo o cambia a una vista limpia solo con la traducción.
• Conserva bloques de código, código en línea, fórmulas matemáticas, enlaces y diseños modernos complejos sin romper la maquetación.
• Selecciona cualquier frase para traducirla u obtener una explicación contextual con IA; mantén Alt/Option al pasar el cursor para traducir un párrafo; pulsa Alt/Option + T en cuadros de texto para traducir borradores al instante.
• Compatible con 12 idiomas de destino (español, inglés, chino simplificado y tradicional, japonés, coreano, francés, alemán, portugués de Brasil, ruso, italiano y árabe) con detección automática del idioma del navegador.

COMPAÑERO DE LECTURA PARA ARXIV Y EXPLICACIÓN DE GRÁFICOS CON IA
• En artículos HTML de arXiv, añade botones discretos para resumir secciones, analizar tablas en Markdown, obtener una visión general y explicar teoremas o algoritmos.
• Pasa el cursor sobre diagramas o figuras técnicas para generar un resumen estructurado y traducir las etiquetas dentro de la imagen con tu propio modelo de visión.
• Incluye reglas personalizadas por sitio y un puente seguro para scripts de usuario con lista blanca de dominios.

VISOR DE PDF BILINGÜE (EN LÍNEA Y LOCALES file://)
• Abre archivos PDF locales o en línea lado a lado manteniendo intactos el diseño, las fórmulas y las figuras.
• Incluye explicación de figuras con un clic, recorte de áreas, vista de lectura fluida y exportación a Markdown (diseñado para PDF con texto seleccionable).

SUBTÍTULOS DOBLES EN YOUTUBE Y NETFLIX
• Muestra subtítulos bilingües sincronizados reutilizando las pistas de subtítulos existentes sin solicitudes adicionales.
• Incluye barra lateral con búsqueda y salto directo por marca de tiempo, segmentación inteligente de subtítulos automáticos y exportación a SRT (no transcribe audio).

MOTORES FLEXIBLES Y PRIVACIDAD LOCAL
• Empieza gratis al instante con traducción automática integrada o traducción sin conexión de Chrome, o conecta tu propia clave API compatible o servidor de modelos local (BYOK).
• Sin servidor propio, sin anuncios y sin seguimiento. Tus ajustes, caché y claves API se guardan localmente en tu navegador.

100% gratuito y de código abierto (Licencia MIT).
```

---

## 5. Português do Brasil（`pt_BR`）

```text
Juxta é uma extensão de código aberto para ler páginas web, artigos do arXiv, PDFs e legendas do YouTube e Netflix em dois idiomas — sem conta, sem paywall e sem telemetria.

LEITURA BILÍNGUE EM PÁGINAS WEB
• Exibe a tradução em tempo real logo abaixo de cada parágrafo ou alterna para o modo somente tradução.
• Preserva blocos de código, código inline, fórmulas matemáticas, links e layouts modernos complexos sem quebrar a página.
• Selecione qualquer termo para traduzir ou ver uma explicação contextual com IA; segure Alt/Option ao passar o mouse para traduzir um parágrafo; pressione Alt/Option + T em campos de texto para traduzir rascunhos na hora.
• Suporte a 12 idiomas de destino (português do Brasil, inglês, espanhol, francês, alemão, italiano, russo, árabe, japonês, coreano e chinês simplificado/tradicional) com detecção automática do idioma do navegador.

HOOKS DE LEITURA NO ARXIV E LEITURA DE GRÁFICOS COM IA
• Em artigos HTML do arXiv, exibe botões discretos para resumir seções, analisar tabelas em Markdown, gerar um resumo geral e explicar teoremas ou algoritmos.
• Passe o mouse sobre diagramas e figuras científicas para gerar um resumo estruturado e traduzir os rótulos dentro da imagem usando seu próprio modelo multimodal.
• Suporta regras personalizadas por site e uma ponte segura para userscripts com lista de domínios permitidos.

LEITOR DE PDF BILÍNGUE (ONLINE E ARQUIVOS LOCAIS file://)
• Abra PDFs locais ou online lado a lado mantendo intactos o layout, fórmulas e figuras originais.
• Inclui resumo rápido de figuras, recorte de área para análise, modo de leitura limpa e exportação em Markdown (para PDFs com texto selecionável).

LEGENDAS DUPLAS NO YOUTUBE E NETFLIX
• Exibe legendas bilíngues sincronizadas reutilizando as faixas de legenda já carregadas, sem requisições extras.
• Conta com barra lateral pesquisável com clique para avançar no vídeo, segmentação inteligente de legendas automáticas e exportação em SRT (não faz transcrição de áudio).

MOTORES FLEXÍVEIS E PRIVACIDADE LOCAL
• Comece grátis imediatamente com tradução integrada ou tradução offline do Chrome, ou conecte sua própria chave de API compatível ou servidor de modelos local (BYOK).
• Sem servidor próprio, sem anúncios e sem rastreamento. Configurações, cache e chaves de API ficam armazenados localmente no navegador.

100% gratuito e de código aberto (Licença MIT).
```
