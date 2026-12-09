# 🎨 Fox Lander 全遊戲 24 顆 3D 資產 2D 設計圖 Prompt 總表（v2｜手繪線條繪本風）

> **使用方式**：在 Google Flow 使用 **🍌 Nano Banana 3（0 credits、1:1 正方形）** 直接複製下方英文 Prompt 產圖，下載後依「**輸入檔名**」存進 `tools/windows-3d-pipeline/input_2d/`，再跑 Colab `docs/trellis_batch_3d.ipynb`（或本機 `run_batch_3d.py`）即可自動分流輸出至 `assets/models/`。
> **風格基準**：詳見 [`../../docs/美術風格定案.md`](../../docs/美術風格定案.md)（v2 統一風格：**高瘦手繪線條可動狐狸 ＋ 低細節手繪線條建築（房前屋頂皆有狐狸頭）**）。

---

## 一、主角狐狸（4 款｜高瘦手繪線條 A-pose，支援 7 大動作綁骨 → `assets/models/characters/`）

> 預設烘焙規格：`--character-ratio 0.25~0.30`、`--character-tex 512`（或 `1024`）  
> 關鍵要求：**高瘦修長體態**、**直立 A-pose 四肢與身體清楚分開**（方便後續 `blender_rig_fox.py` 綁骨做站立／四肢行走／趴下／睡覺／砍樹／煮飯／搬運）、**深棕手繪墨線輪廓＋低細節霧面粉彩平塗**（去光滑盲盒公仔感）。

### 1. `fox_adult_p1.png` — 成年橘狐（P1 主力）
```text
A single charming low-detail stylized 3D game character of a tall slender orange fox villager, inspired by the hand-drawn storybook ink-line and pastel watercolor aesthetic of Cats & Soup. Slim elongated body and longer slender legs and arms, clearly separated limbs in a clean upright standing A-pose (arms slightly out from sides, feet slightly apart, ready for 3D rigging), tall pointed ears with dark brown tips, dark brown lower paws, slender fluffy orange tail with a white tip, cream-white belly and cheeks, minimal cute face with tiny black dot eyes, small black nose, gentle 'w' smile and soft pink blush. Crisp subtle dark brown hand-drawn ink outline linework, flat matte simple pastel gouache colors, intentionally simplified low-poly game asset look without glossy 3D render polish or fine fur detail. Clean front 3/4 view showing full body centered, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no clothes, no props, no text.
```

### 2. `fox_child_p1.png` — 孩童橘狐（scale 0.62）
```text
A single charming low-detail stylized 3D game character of a young slender baby orange fox cub villager, inspired by the hand-drawn storybook ink-line and pastel watercolor aesthetic of Cats & Soup. Slightly shorter slim body with bigger tall pointed ears and clear slender arms and legs, clearly separated limbs in a clean upright standing A-pose (arms slightly out from sides, feet slightly apart, ready for 3D rigging), bright pastel apricot-orange fur with cream-white belly and cheeks, dark brown ear tips and tiny dark brown paws, small fluffy tail with a white tip, minimal cute face with tiny black dot eyes, sweet smile and soft pink blush. Crisp subtle dark brown hand-drawn ink outline linework, flat matte simple pastel gouache colors, intentionally simplified low-poly game asset look without glossy 3D render polish or fine fur detail. Clean front 3/4 view showing full body centered, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no clothes, no props, no text.
```

### 3. `fox_elder_p1.png` — 老年橘狐（scale 0.94，口鼻眉間霜白）
```text
A single charming low-detail stylized 3D game character of a gentle tall slender elder orange fox villager, inspired by the hand-drawn storybook ink-line and pastel watercolor aesthetic of Cats & Soup. Slim elongated body with slender arms and legs, clearly separated limbs in a clean upright standing A-pose (arms slightly out from sides, feet slightly apart, ready for 3D rigging), warm muted pastel orange fur with frosty cream-white muzzle, gentle white eyebrows and cream belly, dark brown ear tips and lower paws, slender fluffy tail with wide white tip, kind minimal face with sweet sleepy-happy black dot eyes and soft pink blush. Crisp subtle dark brown hand-drawn ink outline linework, flat matte simple pastel gouache colors, intentionally simplified low-poly game asset look without glossy 3D render polish or fine fur detail. Clean front 3/4 view showing full body centered, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no clothes, no props, no text.
```

### 4. `fox_adult_p2.png` — 成年藍狐（P2 雙人模式冰川銀藍隊）
```text
A single charming low-detail stylized 3D game character of a tall slender pastel glacier-blue fox villager, inspired by the hand-drawn storybook ink-line and pastel watercolor aesthetic of Cats & Soup. Slim elongated body and longer slender legs and arms, clearly separated limbs in a clean upright standing A-pose (arms slightly out from sides, feet slightly apart, ready for 3D rigging), tall pointed ears with dark slate-blue tips, dark slate-blue lower paws, slender fluffy pastel sky-blue tail with a snowy-white tip, snowy-white belly and cheeks, minimal cute face with tiny black dot eyes, tiny dark nose, gentle 'w' smile and soft pink blush. Crisp subtle dark brown hand-drawn ink outline linework, flat matte simple pastel gouache colors, intentionally simplified low-poly game asset look without glossy 3D render polish or fine fur detail. Clean front 3/4 view showing full body centered, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no clothes, no props, no text.
```

---

## 二、建築與設施（20 款｜低細節手繪線條繪本風 ＋ 房前屋頂狐狸頭 → `assets/models/buildings/`）

> 預設烘焙規格：`--building-ratio 0.15`、`--building-tex 512`（目標 800～1,800 tris）  
> 關鍵要求：**所有帶屋頂建築的房前屋頂山牆都要有簡約狐狸頭標誌**、**降低畫質細節**（去細木紋／磚紋與寫實光影）、帶**柔和深棕手繪墨線輪廓＋霧面粉彩平塗**。

### A. 住宅與基礎建設（5 款）

#### 1. `house.png` — 木頭小屋（1×1，3 人｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a small rustic wooden cottage with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, thick simple terracotta roof slabs, a simple wooden plank door, one flat yellow glowing square window, and a chunky grey stone chimney. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 2. `house_clay.png` — 黏土磚房（2×1，6 人｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a medium rectangular clay-brick house (2x1 proportion) with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, warm terracotta plaster walls, chunky grey corner stone blocks, thick simple terracotta roof slabs, wooden door, and two flat yellow glowing square windows. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 3. `house_stone.png` — 石鐵大宅（2×2，10 人｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a sturdy two-story stone and iron manor house (2x2 square footprint) with a cute simple geometric fox head crest emblem prominently mounted on the front roof gable, chunky grey stone walls, dark slate iron roof trim, thick simple terracotta roof slabs, wooden door, simple flat yellow glowing square windows, and a chunky stone chimney. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 4. `bridge.png` — 過河木橋（1×1，兩側欄杆）
```text
A single simple low-detail rough low-poly 3D game asset of a sturdy slightly arched wooden footbridge with chunky timber deck planks, low blocky wooden railings on both left and right sides, and small simple fox-ear-shaped wooden end posts. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire bridge centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no water, no extra props.
```

#### 5. `warehouse.png` — 物資倉庫（1×1｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a rustic village storage barn warehouse with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, wide double wooden doors, chunky grey stone base, thick simple terracotta roof slabs, and two tiny blocky wooden crates beside the wall. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

---

### B. 採集與生產設施（9 款）

#### 6. `forager.png` — 食物採集屋（1×1｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a cozy open-front wooden forager hut with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, sloped terracotta roof slabs, blocky wooden table holding simple colorful berry baskets, and chunky timber support posts. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 7. `lumber.png` — 伐木場（1×1｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a rustic lumberjack sawmill shed with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, open timber shed roof, chunky chopping stump with a simple low-poly axe, and a neat stack of blocky cut wooden logs. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 8. `forester.png` — 造林伐木場（1×1｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a cozy forester cabin with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, mossy soft-green roof slabs, timber walls, a small wooden nursery planter box holding tiny blocky green tree saplings, and stacked logs. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 9. `mine.png` — 採礦洞（1×1｜入口橫樑狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a blocky rocky quarry mine entrance built into a small faceted grey stone mound with heavy square wooden support beams, a cute simple geometric wooden fox head badge on the top entrance beam, a short wooden rail track, and a simple minecart with grey ore chunks. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire structure centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 10. `claypit.png` — 黏土場（1×1｜雨棚狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a rustic clay digging workshop with a small wooden pitched awning featuring a cute simple geometric wooden fox head emblem on the front gable, a blocky terracotta clay mound, stacks of clay bricks drying on a rack, and a simple wooden bucket. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire structure centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 11. `farm.png` — 狐狸農田（1×1）
```text
A single simple low-detail rough low-poly 3D game asset of a neat square village farm plot with low blocky wooden fence borders, tidy rows of faceted dark brown tilled soil ridges, and a tiny wooden seed crate at one corner. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine texture, no realistic rendering, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire farm plot centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 12. `orchard.png` — 四季果園（模組化果樹單元）
```text
A single simple low-detail rough low-poly 3D game asset of a charming stylized fruit orchard tree with a chunky warm brown trunk, simple blocky layered green foliage clusters, and a few matte warm pastel orange-red round fruits nestled in the canopy. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no realistic rendering, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire tree centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 13. `windmill.png` — 磨粉風車（1×1｜門楣狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a chunky tapered stone and timber flour windmill tower with a conical terracotta roof, a cute simple geometric wooden fox head badge above the wooden door, one small glowing yellow square window, and four simple flat rectangular wooden windmill sails on the front. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire windmill centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 14. `fishing.png` — 岸邊漁屋（1×1｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a cozy wooden lakeside fishing hut built on short chunky timber stilts with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, a small wooden pier deck, terracotta pitched roof, blocky wooden barrel, and a simple fishing rod leaning on the railing. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no water, no extra props.
```

---

### C. 醫療與幸福設施（6 款）

#### 15. `clinic.png` — 狐狸診所（1×1｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a cozy blocky wooden and warm cream-white plaster village clinic cottage with a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, a bold matte red cross sign on the front wall, thick simple teal-or-terracotta roof slabs, wooden door, and a flat yellow glowing square window. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 16. `hospital.png` — 孤島醫院（2×1｜屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a sturdy two-story rectangular village hospital (2x1 proportion) with warm cream-white plaster walls, a cute simple geometric wooden fox head emblem prominently mounted on the front roof gable, a bold matte red cross emblem above the entrance, chunky grey stone base, thick simple roof slabs, and flat yellow glowing square windows. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire building centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 17. `kitchen.png` — 狐狸廚房（1×1｜屋棚狐狸頭＋大鍋＋櫥櫃）
```text
A single simple low-detail rough low-poly 3D game asset of a cozy outdoor village kitchen enclosed by a low chunky wooden fence with one front opening, featuring a small half-awning terracotta roof with a cute simple geometric wooden fox head emblem on the front roof gable, a blocky stone hearth with a big dark iron soup pot, and a simple wooden kitchen counter cabinet. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, no intricate textures, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire outdoor kitchen centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 18. `swing.png` — 盪鞦韆（1×1）
```text
A single simple low-detail rough low-poly 3D game asset of a cute sturdy wooden playground A-frame swing set with chunky timber beams, a tiny cute geometric wooden fox head medallion on the top beam, and a single simple blocky wooden plank seat hanging on thick ropes. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire swing set centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 19. `garden.png` — 觀賞花亭（3×2｜涼亭屋頂狐狸頭）
```text
A single simple low-detail rough low-poly 3D game asset of a cozy rectangular village garden pavilion courtyard (3x2 proportion) featuring a chunky wooden gazebo with a terracotta pitched roof and a cute simple geometric wooden fox head emblem on the front pavilion gable, two low blocky stone lanterns, simple geometric flower beds with matte pastel blooms, and flat grey stepping stones. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine wood grain, no realistic rendering, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire garden courtyard centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no extra props.
```

#### 20. `campfire.png` — 溫暖營火（1×1，火焰保留遊戲內動態粒子）
```text
A single simple low-detail rough low-poly 3D game asset of a cozy village stone firepit ring made of chunky faceted grey stones, stacked crosswise wooden logs in the center, and two simple low blocky wooden log benches placed beside the ring. Inspired by cozy hand-drawn storybook aesthetics with subtle dark brown hand-drawn ink linework edges, intentionally simplified low-detail flat matte color blocks, minimal chunky geometric shapes, no fine texture, no realistic rendering, warm muted pastel earthy palette. Clean 3/4 isometric view showing the entire firepit centered with clean flat base, soft flat even lighting, pure solid white background, no ground plane, no cast shadows, no text, no smoke, no extra props.
```
