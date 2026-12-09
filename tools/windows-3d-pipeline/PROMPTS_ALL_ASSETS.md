# 🎨 Fox Lander 全遊戲 24 顆 3D 資產 2D 設計圖 Prompt 總表

> **使用方式**：在 Google Flow 使用 **🍌 Nano Banana 3（0 credits、1:1 正方形）** 直接複製下方英文 Prompt 產圖，下載後依「**輸入檔名**」存進 `tools/windows-3d-pipeline/input_2d/`，再跑 `run_batch_3d.py` 即可自動分流輸出至 `assets/models/`。
> **風格基準**：詳見 [`../../docs/美術風格定案.md`](../../docs/美術風格定案.md)（雙軌策略：**粗糙極簡積木建築 ＋ 精緻微縮主角狐狸**）。

---

## 一、主角狐狸（4 款｜《貓咪和湯》繪本柔霧可愛風 → `assets/models/characters/`）

> 預設烘焙規格：`--character-ratio 0.30`、`--character-tex 1024`（目標 3,000～6,000 tris）
> 畫風方向：**參考《貓咪和湯》（Cats & Soup）** — 圓滾滾豆子身形、大圓頭短手腳、柔霧粉彩手繪水彩／粉蠟筆質感、極簡黑豆眼＋粉嫩腮紅＋可愛小嘴（不要尖銳硬邊寫實毛髮）。

### 1. `fox_adult_p1.png` — 成年橘狐（P1 主力）
```text
A single super adorable cozy 3D game character figurine of a chubby little orange fox villager, inspired by the warm hand-painted storybook aesthetic of Cats & Soup. Soft rounded chubby bean-shaped body, big round head with fluffy cream cheeks, cute tiny stubby paws, big fluffy warm apricot-orange tail with a creamy white tip, soft dark brown ear tips, minimal cute face with tiny glossy black dot eyes, tiny black nose, gentle 'w' smile and soft pastel pink rosy blush cheeks. Soft matte pastel gouache and watercolor hand-painted shading, gentle smooth stylized forms without harsh angular facets, standing upright in a cute friendly neutral pose, clean 3/4 front view showing full body centered, soft even warm daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no props.
```

### 2. `fox_child_p1.png` — 孩童橘狐（scale 0.62，大頭圓滾滾）
```text
A single super adorable cozy 3D game character figurine of a tiny chubby baby fox cub villager, inspired by the warm hand-painted storybook aesthetic of Cats & Soup. Extra-round oversized chubby head, big soft fluffy ears, plump little round body with tiny stubby paws, small fluffy tail with a white tip, bright pastel apricot-orange fur with creamy white cheeks and belly, minimal cute face with big tiny black dot eyes, sweet little smile and soft pink rosy blush cheeks. Soft matte pastel gouache and watercolor hand-painted shading, gentle smooth stylized forms without harsh angular facets, standing upright in an adorable playful neutral pose, clean 3/4 front view showing full body centered, soft even warm daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no props.
```

### 3. `fox_elder_p1.png` — 老年橘狐（scale 0.94，口鼻眉間霜白）
```text
A single super adorable cozy 3D game character figurine of a gentle chubby elder fox villager, inspired by the warm hand-painted storybook aesthetic of Cats & Soup. Soft rounded plump bean-shaped body, big round head with soft frosty cream-white fur around the muzzle, gentle white eyebrows and fluffy cream chest, warm muted pastel orange fur, fluffy tail with wide white tip, tiny stubby paws, kind minimal face with sweet sleepy-happy black dot eyes and soft rosy blush cheeks. Soft matte pastel gouache and watercolor hand-painted shading, gentle smooth stylized forms without harsh angular facets, standing upright in a calm cozy neutral pose, clean 3/4 front view showing full body centered, soft even warm daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no props.
```

### 4. `fox_adult_p2.png` — 成年藍狐（P2 雙人模式冰川銀藍隊）
```text
A single super adorable cozy 3D game character figurine of a chubby little pastel glacier-blue fox villager, inspired by the warm hand-painted storybook aesthetic of Cats & Soup. Soft rounded chubby bean-shaped body, big round head with snowy-white fluffy cheeks and chest, cute tiny stubby paws, big fluffy pastel sky-blue tail with a snowy-white tip, soft slate-blue ear tips, minimal cute face with tiny glossy black dot eyes, tiny dark nose, gentle 'w' smile and soft pastel pink rosy blush cheeks. Soft matte pastel gouache and watercolor hand-painted shading, gentle smooth stylized forms without harsh angular facets, standing upright in a cute friendly neutral pose, clean 3/4 front view showing full body centered, soft even warm daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no props.
```

---

## 二、建築與設施（20 款｜粗糙極簡低多邊形風 → `assets/models/buildings/`）

> 預設烘焙規格：`--building-ratio 0.15`、`--building-tex 512`（目標 800～2,000 tris）

### A. 住宅與基礎建設（5 款）

#### 1. `house.png` — 木頭小屋（1×1，3 人）✅ *已定稿並有實測 `.glb`：`docs/art-reference/house_rough_approved.glb`*
```text
A single simple rough low-poly 3D game asset of a small rustic wooden cottage with thick terracotta roof slabs, a simple wooden plank door, one flat yellow square window, chunky stone chimney, and a minimal geometric low-poly wooden fox head emblem on the gable for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, matte terracotta orange roof, simple flat yellow glowing square window, chunky grey stone blocks). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 2. `house_clay.png` — 黏土磚房（2×1，6 人）
```text
A single simple rough low-poly 3D game asset of a medium rectangular clay-brick house (2x1 proportion) with warm terracotta plaster walls, chunky corner stone blocks, thick tiled terracotta roof, wooden door, two simple flat yellow glowing square windows, and a minimal geometric wooden fox gable badge for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, clay brick red, matte terracotta orange roof, simple flat yellow glowing square window, chunky grey stone blocks). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 3. `house_stone.png` — 石鐵大宅（2×2，10 人）
```text
A single simple rough low-poly 3D game asset of a sturdy two-story stone and iron manor house (2x2 square footprint) with chunky grey stone block walls, dark iron roof trim, thick terracotta orange roof slabs, arched wooden door, simple flat yellow glowing square windows, stone chimney, and a minimal geometric fox crest on the gable for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (chunky grey stone blocks, dark slate iron trim, warm brown timber, matte terracotta orange roof, simple flat yellow glowing square windows). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 4. `bridge.png` — 過河木橋（1×1，兩側欄杆）
```text
A single simple rough low-poly 3D game asset of a sturdy slightly arched wooden footbridge with chunky timber deck planks and low blocky wooden railings on both left and right sides for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, dark wood posts, chunky grey stone end blocks). Clean 3/4 isometric view showing the entire bridge centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no water, no extra props.
```

#### 5. `warehouse.png` — 物資倉庫（1×1）
```text
A single simple rough low-poly 3D game asset of a sturdy village storage warehouse barn with wide double wooden plank doors, chunky stone foundation, thick terracotta orange pitched roof, and two small blocky wooden supply crates stacked right beside the wall for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, matte terracotta orange roof, chunky grey stone blocks). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

---

### B. 採集與生產設施（9 款）

#### 6. `forager.png` — 食物採集屋（1×1）
```text
A single simple rough low-poly 3D game asset of a cozy open-front wooden forager hut with a sloped terracotta shingle roof, blocky wooden table holding simple colorful low-poly berry baskets, and timber support posts for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, matte terracotta orange roof, muted berry red and leaf green accents). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 7. `lumber.png` — 伐木場（1×1）
```text
A single simple rough low-poly 3D game asset of a rustic lumberjack sawmill shed with an open timber lean-to roof, a chunky chopping stump with a simple low-poly axe, and a neat stack of blocky cut wooden logs for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, matte terracotta orange roof, light tan cut log ends, chunky grey stone base). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 8. `forester.png` — 造林伐木場（1×1）
```text
A single simple rough low-poly 3D game asset of a cozy forester cabin with a mossy green-trimmed terracotta roof, timber walls, a small wooden nursery planter box holding tiny blocky green tree saplings, and stacked logs for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, matte terracotta roof, soft forest green saplings, chunky grey stone base). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 9. `mine.png` — 採礦洞（1×1）
```text
A single simple rough low-poly 3D game asset of a blocky rocky quarry mine entrance built into a small faceted grey stone mound with heavy square wooden support beams, a short wooden rail track, and a simple low-poly minecart filled with grey ore chunks for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (chunky grey stone blocks, dark iron grey, warm brown timber beams). Clean 3/4 isometric view showing the entire structure centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 10. `claypit.png` — 黏土場（1×1）
```text
A single simple rough low-poly 3D game asset of a rustic clay digging workshop with a small wooden awning, a blocky earthen clay mound, stacks of terracotta clay bricks drying on a wooden rack, and a simple wooden bucket for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (terracotta clay red, warm brown timber, sandy beige earth, chunky grey stone). Clean 3/4 isometric view showing the entire structure centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 11. `farm.png` — 狐狸農田（1×1，模組化田埂與小屋）
```text
A single simple rough low-poly 3D game asset of a neat square village farm plot with low blocky wooden fence borders, tidy rows of faceted dark brown tilled soil ridges, and a tiny wooden tool box at one corner for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, warm muted earthy palette (rich earthy brown soil, warm brown timber fence, soft golden wheat accents). Clean 3/4 isometric view showing the entire farm plot centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 12. `orchard.png` — 四季果園（模組化果樹單元）
```text
A single simple rough low-poly 3D game asset of a charming stylized low-poly fruit orchard tree with a chunky faceted warm brown trunk, blocky layered green foliage clusters, and a few matte warm orange-red round low-poly fruits nestled in the canopy for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, warm muted earthy palette (warm brown trunk, matte leafy green, terracotta-orange fruits). Clean 3/4 isometric view showing the entire tree centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 13. `windmill.png` — 磨粉風車（1×1）
```text
A single simple rough low-poly 3D game asset of a chunky tapered stone and timber flour windmill tower with a conical terracotta orange roof, a simple wooden door, one small glowing yellow square window, and four simple flat rectangular wooden windmill sails on the front for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (chunky grey stone, warm brown timber, matte terracotta orange roof, cream canvas sails). Clean 3/4 isometric view showing the entire windmill centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 14. `fishing.png` — 岸邊漁屋（1×1）
```text
A single simple rough low-poly 3D game asset of a cozy wooden lakeside fishing hut built on short chunky timber stilts with a small wooden pier deck, terracotta pitched roof, blocky wooden barrel, and a simple low-poly fishing rod leaning on the railing for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, matte terracotta orange roof, muted slate blue accents). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no water, no extra props.
```

---

### C. 醫療與幸福設施（6 款）

#### 15. `clinic.png` — 狐狸診所（1×1）
```text
A single simple rough low-poly 3D game asset of a cozy blocky wooden and warm cream-white plaster village clinic cottage with a bold matte red cross emblem on the front wall, thick terracotta orange roof slabs, wooden door, and a warm yellow glowing square window for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm cream plaster, warm brown timber, matte terracotta orange roof, muted medical red cross). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 16. `hospital.png` — 孤島醫院（2×1）
```text
A single simple rough low-poly 3D game asset of a sturdy two-story rectangular village hospital (2x1 proportion) with warm cream-white plaster walls, chunky grey stone foundation, thick terracotta orange roof, a bold matte red cross emblem above the entrance, and warm yellow glowing square windows for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm cream plaster, chunky grey stone, matte terracotta orange roof, muted medical red cross, simple flat yellow glowing windows). Clean 3/4 isometric view showing the entire building centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 17. `kitchen.png` — 狐狸廚房（1×1，室外圍欄＋大鍋＋櫥櫃）
```text
A single simple rough low-poly 3D game asset of a cozy outdoor village kitchen enclosed by a low chunky wooden fence with one front opening, featuring a blocky stone hearth with a big dark iron stew pot, a simple wooden kitchen counter cabinet, and a small half-awning terracotta roof for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, no intricate carvings, warm muted earthy palette (warm brown timber, chunky grey stone, dark iron pot, matte terracotta orange awning). Clean 3/4 isometric view showing the entire outdoor kitchen centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 18. `swing.png` — 盪鞦韆（1×1）
```text
A single simple rough low-poly 3D game asset of a cute sturdy wooden playground A-frame swing set with chunky timber beams and a single simple blocky wooden plank seat hanging on thick ropes for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, warm muted earthy palette (warm brown timber, light tan rope, small terracotta decorative end caps). Clean 3/4 isometric view showing the entire swing set centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 19. `garden.png` — 觀賞花亭（3×2，涼亭＋石燈＋花圃）
```text
A single simple rough low-poly 3D game asset of a cozy rectangular village garden pavilion courtyard (3x2 proportion) featuring a chunky wooden gazebo with a terracotta pitched roof, two low blocky stone lanterns, simple geometric flower beds with matte warm orange and pink blooms, and flat grey stepping stones for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, warm muted earthy palette (warm brown timber, matte terracotta roof, chunky grey stone, soft garden green and warm flower colors). Clean 3/4 isometric view showing the entire garden courtyard centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra trees or props.
```

#### 20. `campfire.png` — 溫暖營火（1×1，火焰光效保留遊戲內動態粒子）
```text
A single simple rough low-poly 3D game asset of a cozy village stone firepit ring made of chunky faceted grey stones, stacked crosswise wooden logs in the center, and two simple low blocky wooden log benches placed beside the ring for a cozy indie fox island game. Chunky blocky geometric shapes, flat-shaded matte solid color blocks with visible polygon facets, minimal simplified details, no fine wood grain, warm muted earthy palette (chunky grey stone blocks, warm brown timber logs, warm glowing amber embers in the center). Clean 3/4 isometric view showing the entire firepit centered with clean flat base, soft even daylight studio lighting, pure solid white background, no ground plane, no cast shadows, no text, no smoke, no extra props.
```
