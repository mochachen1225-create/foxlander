# 🦊 Fox Lander — Windows 本機 3D 資產製作包（純商用 TRELLIS + Blender）

這套工具包專為 **Windows 電腦** 整理，拉下 GitHub 倉庫即可直接開始產出與驗收 Fox Lander 的所有 3D 模型（`.glb`），並同步推回 GitHub 給 Mac 與網頁遊戲使用。

---

## 一、在 Windows 電腦拉下專案

開啟 **PowerShell**（建議裝好 [Git for Windows](https://git-scm.com/download/win)）：

```powershell
git clone https://github.com/mochachen1225-create/foxlander.git
cd foxlander
```

（若已經 clone 過，只要執行 `git pull` 即可拿到最新內容。）

---

## 二、先確認你的 Windows 電腦顯卡規格

| 硬體配置 | 本機可執行的步驟 | 建議做法 |
| :--- | :--- | :--- |
| **Intel CPU + NVIDIA 獨顯**（RTX 3060 12GB / 4070 / 4080 / 4090 等，支援 CUDA） | ✅ **全流程本機跑完**（2D 前處理 → TRELLIS 轉 3D → Blender 烘焙減面 → Three.js 預覽） | 直接跑下方「三、本機一鍵安裝」與「四、批次產出 3D」，**0 點數、無時間上限**！ |
| **純 Intel CPU / Intel 內顯 / Intel Arc**（沒有 NVIDIA CUDA） | ✅ 2D 去雜點壓白底前處理<br>✅ Blender 減面 / 烘焙 / 壓縮<br>✅ 本機開遊戲預覽 Three.js 3D | TRELLIS 模型推論需要 NVIDIA CUDA，請先用本機 `preprocess_2d.py` 整理好圖片，再丟進 `docs/trellis_batch_3d.ipynb`（Google Colab L4 / A100 GPU）批次轉 `.glb`，下載回來放到 `assets/models/`。 |

---

## 三、本機一鍵安裝（Windows PowerShell）

### 事前安裝（只做一次）
1. **Python 3.11 或 3.12**：[python.org](https://www.python.org/downloads/windows/)（安裝時務必勾選 **Add python.exe to PATH**）。
2. **Blender 4.x（免費開源）**：[blender.org](https://www.blender.org/download/)（預設安裝到 `C:\Program Files\Blender Foundation\Blender 4.x\` 即可，腳本會自動偵測）。
3. **NVIDIA 顯卡驅動**（若有 NVIDIA 獨顯）：確保在 PowerShell 輸入 `nvidia-smi` 看得到顯卡資訊。

### 執行一鍵安裝腳本
在專案根目錄執行：

```powershell
powershell -ExecutionPolicy Bypass -File tools\windows-3d-pipeline\setup_windows.ps1
```

這個腳本會自動：
- 檢查 NVIDIA GPU / CUDA 與 Blender 路徑
- 在 `tools\windows-3d-pipeline\.venv` 建立乾淨的 Python 虛擬環境
- 若有 NVIDIA GPU：下載微軟 **TRELLIS（MIT 純商用授權）** 並安裝純商用套件（**刻意不裝**非商用的 `nvdiffrast`、`diff-gaussian-rasterization`、`kaolin`）
- 若無 NVIDIA GPU：只安裝輕量 2D 前處理所需套件（`pillow` 等）

---

## 四、標準 2D → 3D 批次製作流程

### Step 1：產出 2D 設計圖（Google Flow / Nano Banana 3，0 credits）
- 所有 **20 種建築設施 + 4 款主角狐狸** 的標準英文 Prompt 已整理在：
  - 👉 [`PROMPTS_ALL_ASSETS.md`](./PROMPTS_ALL_ASSETS.md)
- 美術風格定案規格與既有參考圖在：
  - 👉 [`../../docs/美術風格定案.md`](../../docs/美術風格定案.md)
  - 👉 [`../../docs/art-reference/`](../../docs/art-reference/)（含已定稿的 `house_rough_approved.glb`、`house_rough_approved_2k.png`、`fox_adult_p1_2k.png`、`refined_style_reference_2k.png`）
- 下載的 2D 原圖請**依照目標資產 ID 命名**（例如 `house_clay.png`、`windmill.png`、`fox_adult_p1.png`），放進：
  ```text
  tools\windows-3d-pipeline\input_2d\
  ```

### Step 2A：有 NVIDIA GPU — 一鍵全自動批次轉 `.glb`
```powershell
tools\windows-3d-pipeline\.venv\Scripts\python.exe tools\windows-3d-pipeline\run_batch_3d.py
```

腳本會自動完成：
1. **去透明邊緣雜點 + 壓純白底 + 縮成 1024×1024**（避免 3D 飄浮黑點）
2. **TRELLIS（MIT）** 產生高精細頂點色 3D 網格（`.ply`）
3. **Blender 無頭模式** 自動減面、Smart UV 展開、烘焙貼圖、匯出 `.glb`
4. **自動依檔名分流與套用最佳參數**：
   - `fox_*.png`（角色）→ 輸出至 `assets/models/characters/<名稱>.glb`（預設保留 `30%` 面數、`1024px` 貼圖，精緻微縮質感）
   - 其餘檔名（建築）→ 輸出至 `assets/models/buildings/<名稱>.glb`（預設保留 `15%` 面數、`512px` 貼圖，粗糙極簡輕量化）
5. **支援斷點續跑**：已產出的 `.glb` 會自動跳過；想重跑單顆可加 `--only house_clay --force`。

#### 常用參數範例
```powershell
# 只跑單顆測試（強制重跑）
tools\windows-3d-pipeline\.venv\Scripts\python.exe tools\windows-3d-pipeline\run_batch_3d.py --only fox_adult_p1 --force

# 調整建築與角色的減面比例與貼圖解析度
tools\windows-3d-pipeline\.venv\Scripts\python.exe tools\windows-3d-pipeline\run_batch_3d.py --building-ratio 0.15 --building-tex 512 --character-ratio 0.30 --character-tex 1024

# 若 Blender 裝在自訂路徑
tools\windows-3d-pipeline\.venv\Scripts\python.exe tools\windows-3d-pipeline\run_batch_3d.py --blender "D:\Blender\blender.exe"
```

### Step 2B：無 NVIDIA GPU — 本機前處理 + Colab 轉檔
```powershell
# 1. 先在本機批次去雜點壓白底，輸出到 work_tmp\clean_2d\
tools\windows-3d-pipeline\.venv\Scripts\python.exe tools\windows-3d-pipeline\preprocess_2d.py
```
接著將 `tools\windows-3d-pipeline\work_tmp\clean_2d\` 內的圖片上傳到 Google Colab，搭配 `docs\trellis_batch_3d.ipynb`（選 L4 / A100 GPU）轉出 `.glb`，下載後放到 `assets\models\buildings\` 與 `assets\models\characters\`。

---

## 五、本機開遊戲預覽（Three.js 3D）

在專案根目錄啟動本機靜態伺服器（無需安裝 Node.js）：

```powershell
python -m http.server 8080
```

打開瀏覽器前往 `http://localhost:8080` 即可直接玩並預覽遊戲。
若想單獨旋轉檢視 `.glb`，在 Windows 11 可直接用內建「3D 檢視器」或拖進 [gltf-viewer.donmccurdy.com](https://gltf-viewer.donmccurdy.com/) 檢查面數與貼圖。

---

## 六、做完推回 GitHub（同步回 Mac）

`.gitignore` 已自動排除虛擬環境（`.venv`）、TRELLIS 原始碼、模型權重與暫存檔，不會把大檔誤推上 GitHub。做完 `.glb` 後直接推送：

```powershell
git status
git add assets/models
git commit -m "assets(3d): add generated GLB models"
git push
```

---

## 📁 本資料夾檔案總覽

| 檔案 | 用途 |
| :--- | :--- |
| `README.md` | 本使用指南（Windows 拉取、安裝、產出、預覽、推回） |
| `PROMPTS_ALL_ASSETS.md` | 全遊戲 20 種建築 + 4 款狐狸的完整 2D Prompt 清單與命名對照表 |
| `setup_windows.ps1` | Windows PowerShell 一鍵環境安裝腳本 |
| `preprocess_2d.py` | 獨立 2D 純白底去雜點前處理腳本（免 GPU） |
| `run_batch_3d.py` | 純商用 TRELLIS + Blender 批次 2D → `.glb` 主程式（自動分流建築/角色） |
| `blender_bake_glb.py` | Blender 無頭減面 + UV 展開 + 貼圖烘焙 + 匯出 `.glb` 腳本 |
| `input_2d/` | 放待轉 3D 的 2D 設計圖（命名對齊資產 ID） |
