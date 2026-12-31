# 我的AI Coding網頁作品集 | Web Portfolio

> 跨界創新 · 數據驅動 · AI 落地實踐  
> 具備生醫背景、To B / To C 業務談判、影音自媒體操盤與 PMP 專案落地思維的跨界 PM 作品展示集。

![Mobile First](https://img.shields.io/badge/Design-Mobile--First-indigo)
![Tech Stack](https://img.shields.io/badge/Tech-TailwindCSS%20%7C%20JS%20%7C%20Alpine-emerald)
![Status](https://img.shields.io/badge/Status-Completed-blue)
![Author](https://img.shields.io/badge/Author-Mark%20(Chi--Hsiang)-rose)

---

## 📌 關於作者 (About Mark)

我是 **Mark (Chi-Hsiang)**，一位 AI 時代的專案 / 產品經理 (PM)。

走過業務、行銷顧問、自媒體百萬流量操盤與餐飲品牌影音企劃，我習慣以專案經理視角釐清真實商業問題，並透過 **AI 協同開發（Vibe Coding）** 將創意與商業需求在極短週期內轉化為可互動、具備商業價值的 Web 原型與產品。

* **GitHub**: [@MarkVee23](https://github.com/MarkVee23)
* **旗艦作品**: [AI SmartEat 個人飲食決策管理 Web App](https://smart-eating-drab.vercel.app)

---

## 🚀 精選作品目錄 (Portfolio Showcase)

本作品集以**手機優先（Mobile-First）**架構打造，提供即時分類篩選、關鍵字搜尋與獨立專案預覽。

### 🌟 核心個人旗艦作品 (Flagship Projects)
* **PM Studio｜AI 專案管理工作室**（本地端工具，[單檔版](Vibe%20coding%20作品/Web/PM-Studio單檔版.html)）
  * **簡介**：專為專案經理打造的本地端 AI 專案管理工具。從需求訪談出發，依序生成專案企劃書、利害關係人、WBS、甘特圖、燃盡圖、範疇說明書、ITTO 與風險管理，每一步都能修改確認後再一鍵生成下一步。完整版可使用自己的 Claude API 金鑰啟用 AI，資料只存在自己的電腦。
  * **展示版說明**：此為單檔展示版，未提供 AI 生成功能，無須輸入 API 金鑰；各步驟內容由離線範本產生，僅供體驗操作流程。
  * **核心功能**：
    1. 💬 記錄多次需求訪談，AI 整理成 5W2H1E 專案企劃書與利害關係人名冊。
    2. 🗂️ WBS 拆解至工作包，以關鍵路徑法（CPM）排出甘特圖，並依 Sprint 產生燃盡圖。
    3. 🛡️ 產出範疇說明書與 ITTO，風險以 P×I 矩陣與 EMV 分析排序應對建議。
  * **使用技術**：Claude API (Anthropic SDK), Node.js, Streaming (Fetch ReadableStream), CPM 關鍵路徑排程, SVG / Canvas 圖表, LocalStorage API。
  * **單檔版**：單一 HTML 檔即可操作完整流程並匯出 PDF，內建品牌官網改版、運動揪團 App、咖啡店開幕三個虛構範例與各步驟使用說明。

* **[AI SmartEat 個人飲食決策管理 Web App](https://smart-eating-drab.vercel.app)**
  * **簡介**：專為追求健康與體態目標者打造的 AI 飲食決策系統。結合多模態視覺辨識與地理定位演算法，拍照秒解熱量營養素並追蹤長週期趨勢；更可解析菜單或地圖定位探索周邊店家，智慧推薦最佳餐點組合。
  * **核心功能**：
    1. 📸 餐點拍照 AI 辨識熱量、蛋白質、碳水等營養素，生成日/週/月飲食總表。
    2. 📋 上傳餐廳菜單或 Google Map 位置，量身推薦符合目標的餐點。
    3. 📍 新地點即時定位搜尋，自動篩選兼顧飲食目標的周邊餐廳與餐點。
  * **使用技術**：Multimodal AI Vision API, Google Maps & Places API, Geolocation API, Vercel Deployment, Fetch / RESTful API。

* **[餐飲類AI營運管理系統](https://cafe-twin-green.vercel.app/)**
  * **簡介**：專為咖啡廳連鎖與創業經營打造的 AI 營運預測與管理系統，涵蓋開店選址與門市全流程營運。
  * **核心功能**：
    1. 📍 開店位置人流推估與空間設計規劃。
    2. 🧾 人力自動排班、POS 即時營收數據、營運成本與菜單備料管理。
    3. 📊 跨分店績效比較與 AI 營運洞察預測。
  * **使用技術**：*（待補充）*

---

### 🛠️ 實用工具 (Web Tools)
1. **HRM 人才運用分析儀表板**
   * 拖放人資 Excel／CSV 自動辨識主檔、出勤、績效與編制，產出人力配置缺口、加班熱力圖、出勤異常排行、績效矩陣與可調權重的人力效能評分及自動洞察。
   * *使用技術*：SVG Data Visualization, Compression Streams API, File API / FileReader, Drag and Drop API, LocalStorage API。
2. **離線版簡報套版工具**
   * 口語講稿或書面文稿自動清贅字並轉成 Markdown 大綱，套用 PPTX／POTX 模板版面與字型後一鍵下載 PowerPoint；全程在瀏覽器內離線處理，資料不上傳。
   * *使用技術*：Compression Streams API, DOMParser (OOXML), Blob & URL API, Drag and Drop API, IndexedDB。
3. **Excel 智慧套表中心**
   * 資料檔批次套用 Excel 模板，支援儲存格／標籤對應、自動辨識欄位與明細重複列，依檔名規則分批打包 ZIP 並附錯誤報告。
   * *使用技術*：ExcelJS, JSZip, File API / FileReader, Blob & URL API, LocalStorage API。
4. **Excel 樞紐分析工作台**
   * 匯入 Excel 自動生成銷售總覽、區域／產品分析、趨勢與跨月比較，可自訂樞紐表並以 JSON 備份還原。
   * *使用技術*：SheetJS (xlsx), Chart.js API, HTML5 Canvas API, IndexedDB, Drag and Drop API。
5. **Excel 智慧合併與彙整中心**
   * 多份 Excel 四步驟合併：垂直追加、鍵值水平配對、分類彙總、分頁整併，內建資料清洗與去重後匯出報表。
   * *使用技術*：SheetJS (xlsx), File API / FileReader, Blob & URL API, Drag and Drop API。
6. **Excel 自動分析與差異比對**
   * 依主鍵比對新舊兩份 Excel 的新增／刪除／修改，含容錯選項、欄位統計與缺漏值健檢、多檔合併去重，可匯出 .xlsx。
   * *使用技術*：SheetJS (xlsx), File API / FileReader, Drag and Drop API, Tailwind CSS。
7. **B2B 讓利交換條件 (Give & Get) ＆ 報價產生器**
   * 將抽象讓利條件結構化量化，快速計算交換籌碼與錨定報價，守住專案毛利。
   * *使用技術*：HTML5 Canvas API, Chart.js API, Clipboard API, Tailwind CSS。
8. **MOPS 財報數據智慧解析 Dashboard**
   * 台灣公開資訊觀測站財務指標視覺化儀表板，輔助商業競品與基本面分析。
   * *使用技術*：Chart.js API, HTML5 Canvas API, DOM API, Tailwind CSS。
9. **企業資料去識別化中心**
   * 針對資安與個資法規設計的高效資料脫敏工具，支援多欄位規則遮蔽與雜湊。
   * *使用技術*：Web Crypto API, Blob & URL API, DOM API。
10. **個資假名化工具 (Data Pseudonymization)**
   * 批次數據假名化隱私工程工具，運用密碼學雜湊演算法保護敏感識別碼。
   * *使用技術*：Web Crypto API, File API / FileReader, RequestAnimationFrame。

---

### 🌐 網頁專案 (Web Projects)
1. **Mark | AI 時代專案/產品經理 (PM) 履歷網站**
   * 個人形象與全方位能力展示網站，收錄百萬流量企劃成果與 AI PM 交付思維。
   * *使用技術*：Fetch API, Web Audio API, Tailwind CSS, DOM API。
2. **PowerFit 核心體能**
   * 硬派運動健身品牌形象官網，強烈視覺排版與課表互動體驗。
   * *使用技術*：Tailwind CSS, Smooth Scroll API, DOM API。
3. **Starlight Coffee 星光咖啡**
   * 現代極簡風格精品咖啡形象與菜單展示網站，具備風味輪與動態卡片互動。
   * *使用技術*：Intersection Observer API, Web Crypto API, Tailwind CSS。
4. **安心康健 Anxin Health**
   * 頂級私人醫療診所形象網站，呈現高雅色調、預防醫學療程介紹與諮詢預約。
   * *使用技術*：Fetch API, Responsive Viewport API, Tailwind CSS。
5. **明星桌布時鐘**
   * 結合高畫質美圖與即時時鐘顯示的個人化桌面 Web 應用。
   * *使用技術*：LocalStorage API, Date & Time API, Tailwind CSS。
6. **晴光市場與大同大學美食指南**
   * 台北市大同大學與德惠街（晴光市場）區域飲食生態研析儀表板，彙整 17 間指標餐飲價格光譜、晝夜雙軌空間拓樸與互動業態檢索表。
   * *使用技術*：Chart.js API, HTML5 Canvas API, SVG Data Visualization, Lucide Icons。

---

### 🎮 互動遊戲 (Interactive Games)
1. **[🃏 尊爵德州撲克 ROYAL FLUSH](https://markvee23.github.io/royal-flush-poker/)**
   * 以虛擬籌碼進行的線上德州撲克：單人可選難度與 AI 對戰；主揪開設包廂，朋友輸入包廂號碼即可連線對戰，並可開麥克風即時語音討論。
   * *使用技術*：Firebase Firestore, Firebase Auth, PeerJS (WebRTC), MediaDevices getUserMedia, Web Audio API, Tailwind CSS。
2. **珍珠奶茶經營大亨 - MVP**
   * 手搖飲品創業主題經營模擬遊戲，自主調配原料、定價並挑戰營收最大化。
   * *使用技術*：LocalStorage API, Alpine.js Reactive Engine, Tailwind CSS。
3. **星語塔羅｜線上塔羅占卜**
   * 沉浸式線上塔羅占卜，包含 78 張牌陣洗牌、抽牌動畫與完整正逆位中文解牌。
   * *使用技術*：Web Crypto API, Clipboard API, Fetch API。
4. **幸運大抽獎 - 精品尊榮版**
   * 客製化獎項動態旋轉輪盤工具，具備真實物理減速運算與聲光回饋。
   * *使用技術*：HTML5 Canvas API, Web Audio API, RequestAnimationFrame, LocalStorage API。
5. **楊大大飲料店 - 線上訂購系統**
   * 連鎖茶飲數位點單模擬系統，支援客製化甜度冰塊與即時購物車結帳計算。
   * *使用技術*：Fetch API, DOM State Management, Tailwind CSS。

---

### 📊 架構與流程圖表 (Architecture & Diagrams)
1. **AI SmartEat 使用流程資訊圖**
   * 完整定義產品端到端用戶操作流程 (User Flow)，展現產品經理規劃能力。
2. **AI PM 履歷網站架構與成果圖**
   * 梳理網站資訊架構 (IA) 與短影音專案數據成效圖。

---

## 🛠️ 技術棧 (Tech Stack)

* **Core Frontend**: HTML5, Modern JavaScript (ES6+), CSS3
* **CSS Framework**: Tailwind CSS (CDN / Responsive Design)
* **Reactive & State**: Alpine.js
* **Data & File Processing**: SheetJS (xlsx), ExcelJS, JSZip
* **Realtime & Backend**: Firebase (Firestore / Auth), PeerJS (WebRTC)
* **Visual & Animation**: HTML5 Canvas API, Chart.js, Font Awesome, Google Fonts
* **Web APIs**: Web Crypto API, Web Audio API, LocalStorage API, Geolocation API, Intersection Observer API, Fetch API, Clipboard API, File API, Compression Streams API, IndexedDB, Drag and Drop API

---

## 💻 本地預覽 (Local Development)

若要在本機預覽此作品集：

```bash
# 1. 複製專案
git clone https://github.com/MarkVee23/MyWorks.git

# 2. 進入資料夾
cd MyWorks

# 3. 啟動本地伺服器 (以 Python 為例)
python3 -m http.server 8080

# 4. 在瀏覽器打開
open http://localhost:8080/
```

或直接以瀏覽器雙擊打開 `index.html` 即可瀏覽！

---

## 📄 License

This repository is maintained by [Mark (Chi-Hsiang)](https://github.com/MarkVee23). All rights reserved.
