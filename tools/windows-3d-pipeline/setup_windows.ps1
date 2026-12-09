# Fox Lander — Windows 3D Pipeline One-Click Setup (Pure Commercial: TRELLIS MIT + Blender)
# Usage: powershell -ExecutionPolicy Bypass -File tools\windows-3d-pipeline\setup_windows.ps1

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$VenvDir = Join-Path $ScriptDir ".venv"
$TrellisDir = Join-Path $ScriptDir "TRELLIS"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Fox Lander - Windows 3D Pipeline Setup (Pure Commercial)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Check Python
$PythonCmd = $null
foreach ($cmd in @("py -3.12", "py -3.11", "python")) {
    try {
        $ver = Invoke-Expression "$cmd --version 2>&1"
        if ($ver -match "Python 3\.(11|12)") {
            $PythonCmd = $cmd
            Write-Host "[OK] Found $ver ($cmd)" -ForegroundColor Green
            break
        }
    } catch {}
}
if (-not $PythonCmd) {
    Write-Host "[WARN] Python 3.11 or 3.12 not found. Trying default 'python'..." -ForegroundColor Yellow
    $PythonCmd = "python"
    $ver = & python --version 2>&1
    Write-Host "       Using $ver" -ForegroundColor Yellow
}

# 2. Check Blender
$BlenderExe = $null
$blenderCmd = Get-Command blender -ErrorAction SilentlyContinue
if ($blenderCmd) {
    $BlenderExe = $blenderCmd.Source
} else {
    $candidates = Get-ChildItem "C:\Program Files\Blender Foundation\Blender*\blender.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending
    if ($candidates) {
        $BlenderExe = $candidates[0].FullName
    }
}
if ($BlenderExe) {
    $bver = & $BlenderExe --version 2>&1 | Select-Object -First 1
    Write-Host "[OK] Found Blender: $bver ($BlenderExe)" -ForegroundColor Green
} else {
    Write-Host "[WARN] Blender not found! Please install Blender 4.x from https://www.blender.org/download/" -ForegroundColor Yellow
}

# 3. Check NVIDIA GPU / CUDA
$HasNvidia = $false
try {
    $gpuInfo = & nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>&1
    if ($LASTEXITCODE -eq 0 -and $gpuInfo) {
        $HasNvidia = $true
        Write-Host "[OK] NVIDIA GPU detected: $gpuInfo" -ForegroundColor Green
    }
} catch {}

if (-not $HasNvidia) {
    Write-Host "[INFO] No NVIDIA CUDA GPU detected on this machine." -ForegroundColor Yellow
    Write-Host "       Will install lightweight 2D preprocessing tools (Pillow)." -ForegroundColor Yellow
    Write-Host "       For TRELLIS 2D->3D inference, use docs\trellis_batch_3d.ipynb on Google Colab GPU." -ForegroundColor Yellow
}

# 4. Create venv
if (-not (Test-Path $VenvDir)) {
    Write-Host "`n[Step 1] Creating virtual environment at $VenvDir ..." -ForegroundColor Cyan
    Invoke-Expression "$PythonCmd -m venv `"$VenvDir`""
} else {
    Write-Host "`n[Step 1] Virtual environment already exists: $VenvDir" -ForegroundColor Green
}

$VenvPy = Join-Path $VenvDir "Scripts\python.exe"
$VenvPip = Join-Path $VenvDir "Scripts\pip.exe"

& $VenvPy -m pip install --upgrade pip setuptools wheel

# Always install basic 2D preprocessing dependency
& $VenvPip install pillow numpy

if (-not $HasNvidia) {
    Write-Host "`n[DONE] Lightweight Windows setup complete!" -ForegroundColor Green
    Write-Host "Run 2D preprocessing with:" -ForegroundColor Cyan
    Write-Host "  tools\windows-3d-pipeline\.venv\Scripts\python.exe tools\windows-3d-pipeline\preprocess_2d.py" -ForegroundColor White
    exit 0
}

# 5. Clone Microsoft TRELLIS (MIT license, no nvdiffrast / no diff-gaussian-rasterization / no kaolin)
if (-not (Test-Path $TrellisDir)) {
    Write-Host "`n[Step 2] Cloning Microsoft TRELLIS (MIT) ..." -ForegroundColor Cyan
    git clone --recurse-submodules --depth 1 https://github.com/microsoft/TRELLIS.git "$TrellisDir"
} else {
    Write-Host "`n[Step 2] TRELLIS already cloned: $TrellisDir" -ForegroundColor Green
}

# 6. Install PyTorch CUDA + Pure Commercial TRELLIS dependencies
Write-Host "`n[Step 3] Installing PyTorch (CUDA 12.6) + pure-commercial TRELLIS dependencies ..." -ForegroundColor Cyan
Write-Host "         (Intentionally skipping nvdiffrast, diff-gaussian-rasterization, and kaolin)" -ForegroundColor DarkGray

& $VenvPip install torch torchvision xformers --index-url https://download.pytorch.org/whl/cu126
& $VenvPip install spconv-cu126 imageio tqdm easydict opencv-python-headless scipy ninja rembg onnxruntime trimesh pyvista pymeshfix igraph transformers huggingface_hub open3d plyfile einops timm safetensors accelerate diffusers kornia
& $VenvPip install "git+https://github.com/EasternJournalist/utils3d.git@9a4eb15e4021b67b12c460c7057d642626897ec8"

# 7. Verify imports
Write-Host "`n[Step 4] Verifying installation ..." -ForegroundColor Cyan
& $VenvPy -c "import torch, spconv.pytorch, rembg, trimesh; print('OK! Torch:', torch.__version__, 'CUDA available:', torch.cuda.is_available())"

Write-Host "`n==========================================================" -ForegroundColor Green
Write-Host "  Setup Complete! Put 2D PNG/JPGs in:" -ForegroundColor Green
Write-Host "    tools\windows-3d-pipeline\input_2d\" -ForegroundColor White
Write-Host "  Then run:" -ForegroundColor Green
Write-Host "    tools\windows-3d-pipeline\.venv\Scripts\python.exe tools\windows-3d-pipeline\run_batch_3d.py" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Green
