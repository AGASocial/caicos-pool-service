# Pipeline de Runway: "Los chismes de Doña Linda" (personajes consistentes)
Versión: Dec 8, 2026 (CST). Escrito para convertirse en skill. Todo el video sale del conector MCP de Runway (`user-Runway`). **Nunca** se usan GenerateVideo ni GenerateImage de Grok Bot. ffmpeg en el box solo para la postproducción.

## 0. Reglas obligatorias
1. **VERTICAL 9:16 EN CADA LLAMADA A RUNWAY.** Pasa siempre `ratio: "9:16"` en generate_image y generate_video. Si un modelo no acepta vertical, usa otro que sí. **No recortes material horizontal para hacerlo vertical.** Lo que salga horizontal se descarta y no se copia al Mac.
   - `generate_talking_video` **no tiene parámetro de ratio** y siempre devuelve 1088×704 horizontal. **No usarlo para la serie.**
2. Antes de cada tool: `GetDynamicTools` para ver su esquema, y `whoami` para revisar modelos y créditos. Cita `authorizedBy` con el id de autorización de Gabriel en las llamadas a Runway y al Mac.
3. QC obligatorio con frames y Whisper. Corrige solo lo grave; máximo 2 intentos por toma; para detalles menores no se regenera.
4. Si una tool de Runway pide confirmación en una tarjeta, se bloquea o responde "out of credits": **detente y repórtalo** con el detalle. No pruebes otro modelo para saltarte el bloqueo.
5. Contenido:
   - Sin precios. Oferta: "30 días gratis". CTA: "Comenta CHISME".
   - Nunca decir "rastreo GPS en vivo": solo "foto con dirección y hora".
   - Sin logos reales en tenis, teléfonos (nada de triple cámara) ni carros.
   - Nadie se burla de nadie; Linda nunca es el blanco del chiste.
   - Cada capítulo lleva un avance de personaje (ver ARCO-PERSONAJES.md).
6. No publicar, no subir a URLs públicas y no contactar a nadie.

## 1. Archivos
| Qué | Dónde |
|---|---|
| Biblia | `/workspace/la-ruta/chismes-biblia.md` |
| Arco de personajes (se guarda en el repo de Cadenza) | `/workspace/la-ruta/runway/ARCO-PERSONAJES.md` |
| Hojas canon subidas | `runway/canon/`, ids en `runway/assets.json` |
| Retratos canónicos | `runway/portraits/{rafa,linda,mario}.png` |
| Personajes | `runway/characters.json` |
| Keyframes | `runway/keyframes/` (`est-*` = tomas abiertas, `c2-*` = cap. 2), ids en `runway/cap2_keyframes.json` |
| Tomas abiertas | `runway/tomas-abiertas/` + `index.md`; copia en el Mac mini: `/Volumes/extension/videos/tomas-abiertas/` |
| Registro de tareas | `runway/jobs.tsv` (nombre, taskId, créditos restantes, nota) |
| Helpers | `runway/tools/rw.py`, `runway/tools/put.py` |
| Capítulo 2 | `chismes-cap2/` (`audio/`, `clips/`, `assemble.py`, `phone_overlay.py`, `qc/`); descartes en `descartadas-horizontales/` y `rechazadas/` |

## 2. IDs
**Hojas canon (assetId)**

| Hoja | assetId |
|---|---|
| rafa_sheet | e45b3fa8-ab26-44e5-bbd3-75a08b4bfa99 |
| linda_sheet | 14d2ce26-6566-4b75-be27-49f5ad8e33db |
| mario_sheet | f5e84ff7-eb25-496d-9532-836171559678 |
| grupo_sheet | 24ed72b3-46b0-49f9-83fe-cc8947a549bf |
| rafa_face | f0b23280-8772-4590-95a5-21bcd3945e54 |
| linda_face | 65792ebb-dbf0-4036-959d-d4a0ce9c4881 |
| mario_face | ceb64550-4511-43d6-9ba7-0343fc85626f |

Evitar `grupo` como referencia de video: trae íconos tipo WhatsApp.

**Personajes**

| Personaje | Retrato (taskId) | characterId (Runway) | Voz Runway | Voz ElevenLabs en español (voiceId) |
|---|---|---|---|---|
| Rafa (Cadenza) | 4cfd9e44-9419-487a-8757-577f28239a50 | ae362434-12db-460a-8005-33831a8de321 | adam | Alberto, mexicano, `WKDJNxJxUdjcUKZ43p6w` |
| Doña Linda | 856361dc-1b1c-42a1-93a5-260524d67146 | b686b16b-f47e-44df-b2ef-d4573fe32f92 | georgia | Grandma Aurora, latinoamericana, `aYQAm4rWuigkeuRA5i92` |
| Don Mario | ce62be66-759c-4199-b8f4-4ced67ed0033 | 1f3a6123-bc36-4727-8d59-25b2da97b609 | leo | Adrián, mexicano, `INWTGvzKdMrRuRgTL1rY` |
| Maribel (solo voz por ahora) | — | — | — | Luisa, `efcRUax7uSa9kpBwtDPe` |

- Los characterId hablan siempre con su voz Runway en inglés y solo sirven en `generate_talking_video`, que es horizontal. Para la serie, la identidad se mantiene con **retrato + hoja + keyframe**, y el español sale de `generate_speech` con los voiceId de ElevenLabs.
- **Workflow:** no se creó ninguno. Los pasos son pocos, baratos y cada uno necesita QC visual antes del siguiente (keyframe → clip), así que encadenarlos en un workflow no ahorra créditos y quita el punto de control.

**Keyframes de locación** (taskId; reutilizar como `@patio`, `@office`, etc.)

| Locación | taskId |
|---|---|
| patio 5875 Palm Ct | be14e3ab-866d-4fbe-b735-ee600ed2d85b |
| calle | ec696900-c193-46e6-a64c-9a7d92ed31d0 |
| piscina de Mario | 66cbf48a-478b-45ab-9be8-5fd59f74adf6 |
| oficina de Mario | 6c0b2e4c-3b00-4507-9011-618852731bb1 |

Keyframes del cap. 2 (todos 768×1376, 9:16):

| Keyframe | taskId |
|---|---|
| linda-patio | 87c7e509-d4a7-4649-8bb2-53e2a49ed172 |
| rafa-pool | f1405440-8579-473a-8b4d-6044acd63ee0 |
| phone | e653ef38-dc2d-46fe-9021-c2b913f0da5c |
| drawer (ya trae portarretratos en la cómoda) | 88e9c68a-de84-4fcd-b579-3783185286e2 |
| linda-sobre | 64ff7097-d297-43d2-977c-185dd239f456 |
| linda-tel | e036b1ae-307e-438d-ac33-bb0cdb0b93d4 |
| mario-oficina | 88ba5029-8a50-4320-b648-405effc063df |

## 3. Bloques de prompt
**Estilo (inicio de cada prompt):**
```
Pixar-style 3D animated short, vertical 9:16, bright saturated Florida suburban daylight, soft global illumination, turquoise pool water with caustic reflections, palm trees, stucco houses with terracotta roofs, clean expressive character animation, exaggerated comedic timing, shallow depth of field, cinematic but cheerful. Characters must match the reference images exactly. No on-screen text except the phone screen UI when specified. No logos other than the gold "Cadenza" text on Rafa's polo.
```

**Canon**
- **Don Mario:** SIN bigote ni barba, lentes, camisa teal con palmeras, khaki.
- **Linda:** camisa de hibiscos rosados, visera blanca con flamenco, lentes oscuros, argollas doradas. Desde el cap. 2 también argolla de matrimonio dorada en la mano izquierda.
- **Rafa:** gorra navy, polo navy con "Cadenza" dorado, red azul.

Los bloques completos en inglés están en la biblia, §4.

**Plantilla de keyframe** (generate_image, `nano-banana-2.1`, `ratio: "9:16"`, 1K):
- `referenceImages`:
  - `{taskId: <retrato>, tag: "linda"}`
  - `{url: <hoja canon>, tag: "lindasheet"}`
  - `{taskId: <keyframe de locación>, tag: "patio"}`
- Prompt: `<estilo> + "@linda (exactly as in @lindasheet: …canon…) stands in @patio, medium close-up, facing camera, …acción… No text, no logos."`
- Las URLs de hoja vienen de `complete_upload` y caducan en 1–2 días; si caducaron, re-subir el archivo de `runway/canon/`. Los taskId no caducan.

**Tomas sin diálogo** (generate_video, `grok-imagine-1.5-lite`, `ratio: "9:16"`, 720p, `startFrame: {taskId}`): describir solo movimiento, cámara y ambiente, y terminar con "No speech, no music, no text."
- Salida: 704×1280 a 24 fps, más una pista extra de miniatura; en ffmpeg usar `-map 0:v:0`.

**Tomas con diálogo y lip-sync en vertical** (generate_video, `ltx-2.5-fast`, audio a video):
- Parámetros: `ratio: "9:16"`, `resolution: "1080p"`, `startFrame: {taskId: <keyframe>}`, `referenceAudio: [{url, durationSeconds}]` con **un** clip de 2–20 s.
- El video dura lo mismo que el audio.
- Prompt: "…speaks the line in audio 1, lips synced… Static camera, same look and framing as the start frame."
- Estado: **todavía sin validar.** El primer intento fue bloqueado por créditos (ver §7).
- **No usar** `minimax-h3-lite` ni `-highspeed` para lip-sync: probado en 9:16, inventa su propio diálogo y no sigue `referenceAudio`.
- `seedance-2.5` / `-flash` también aceptan `referenceAudio`, pero no con startFrame (solo referenceImages) y cuestan 13–30 cr/s.

## 4. Pasos por episodio
1. Guion con el formato del cap. 1 (Partes, tabla de planos, diálogo, subtítulos EN, prompts). Incluir el **avance de personaje** de ARCO-PERSONAJES.md.
2. Voces: `generate_speech` con `eleven_v4`, `languageCode: "es"` y el voiceId de cada personaje; tags `[sighs]`, `[whispers]`, `[pause]`.
   - Descargar el audio y pasarlo por `chismes-cap2/audio/tighten.py`, que comprime silencios y aplica un atempo leve.
   - Whisper-small sobre cada línea.
3. Keyframes 9:16 con la plantilla de §3. QC visual de canon y logos antes de animar.
4. Clips 9:16:
   - acción o ambiente: grok-lite i2v;
   - diálogo: LTX audio a video con el audio ya ajustado (pista mínima de 2 s, rellenar con `apad`);
   - para ahorrar, las líneas pueden ir como VO sobre insertos o tomas abiertas.
5. Insertos de UI: la barra del teléfono se compone en post con `chismes-cap2/phone_overlay.py`, que tiene tracker por template matching. Muestra un pin blanco, `5875 Palm Ct` y `Jue · 11:02 AM` en DejaVu Sans. Nunca se deja el texto de la UI a la IA.
6. Montaje con `chismes-cap2/assemble.py` (plantilla):
   - **Video:** cada segmento con cover scale a 1080×1920, `fps=24`, `-r 24 -fps_mode cfr` y número exacto de frames.
   - **Audio:** apad y amix con VO, timbre (`audio/ring.wav`, 440+480 Hz con tremolo) y voz de teléfono (highpass 350 / lowpass 3200 + compresor). Base de ambiente del patio al 18 %.
   - **Subtítulos:** ASS en inglés, DejaVu Sans 56 bold, blanco con borde negro 5, MarginV 320. Usar `\an8` arriba cuando tapen la UI o la boca.
   - **Cierre:** tarjeta `card.mp4` de 1.5 s ("Comenta CHISME · Pruébalo 30 días gratis · cadenzaops.com"; sub "Comment CHISME · Try it free for 30 days.").
   - **Final:** crf 19, `+faststart`, loudnorm I=-15.
   - **Versión API:** 2 pasadas con `vbit=int(3100*8/dur-110)` kbps y audio a 96k, objetivo ≤3.2 MB.
7. QC:
   - hoja de frames (14 frames en mosaico 7×2);
   - Whisper `medium` en el final y `small` en la versión API;
   - revisar canon, logos, subtítulos sin tapar la boca, 24 fps CFR y 1080×1920.
8. Caption según la biblia §8: párrafo en español con "foto con dirección GPS y hora", línea 🇺🇸, hashtags y cierre "Comenta CHISME. 30 días gratis en cadenzaops.com".
9. Copia al Mac mini: CopyFromBox no escribe fuera del home del Mac.
   - Copiar a `/Users/gabrielvega/grokbot-transfer/`.
   - Mover con Shell en el Mac (`mv`) a `/Volumes/extension/videos/`.
   - Verificar el tamaño.

## 5. Helpers
- **Subida:**
  1. `init_upload` (filename, fileSize, mimeType) con write_to_file.
  2. `python3 runway/tools/put.py <archivo_init> <archivo_local>`, que imprime uploadId y etag.
  3. `complete_upload` con `parts: [{PartNumber:1, ETag}]`, que devuelve el assetUrl firmado.
- `python3 runway/tools/rw.py task <resultado_generación> <nombre>`: imprime taskId y créditos, y anota en jobs.tsv.
- `python3 runway/tools/rw.py fetch <resultado_get_task> <salida.mp4>`: descarga con curl y reintentos.
- **get_task:** el parámetro es `id`; `wait_seconds` no existe. Esperar con AwaitShell y volver a consultar.
- En generate_video, `modelPickedBy` acepta solo `user` o `assistant`.

## 6. Costos (créditos Runway)
| Paso | Costo |
|---|---|
| Keyframe nano-banana-2.1 1K | 4 |
| grok-imagine-1.5-lite i2v 720p | 3/s + 1 (3 s = 10, 4 s = 13, 5 s = 16) |
| generate_speech eleven_v4 | ~1 por línea corta |
| ltx-2.5-fast audio a video 1080p | 13 por segundo de audio, mínimo 26 (probablemente reserva 20 s = 260 al lanzar) |
| minimax-h3-lite 768p | 4/s (no sirve para lip-sync) |
| generate_talking_video | ~1 por 3 s (horizontal: no usar) |
| create_character, subidas, search_voices | gratis |

**Borradores:** solo `seedance-2.5` tiene `draft` (480p a 20 cr/s), que es más caro que grok-lite a 3 cr/s. Por eso no se usaron borradores: se usaron modelos baratos y máximo 2 intentos por toma.

**Esta corrida:** empezó con 484 y quedan 237, así que se usaron 247.
- 3 retratos canónicos: 12.
- 7 keyframes de tomas abiertas + 7 videos: 140.
- 7 keyframes del cap. 2: 28.
- 9 voces: 9.
- 7 talking videos horizontales (descartados): 15.
- 2 i2v del cap. 2 (teléfono 10 + cajón 13): 23.
- 1 prueba minimax vertical (rechazada): 20.

## 7. Estado y lecciones (Dec 8, 2026, 8:30 PM CST)
- Tomas abiertas 01–07: verticales (704×1280), en el box y en el Mac. Están bien.
- Cap. 2: todo lo vertical sin diálogo está listo:
  - toma del cajón y la carta;
  - inserto del teléfono con overlay;
  - tomas abiertas 02, 04 y 06;
  - audios, timbre y voz de teléfono;
  - tarjeta.

  Faltan los planos con lip-sync en vertical.
- Los 7 talking videos horizontales y el borrador recortado están descartados en `chismes-cap2/descartadas-horizontales/` (no se copiaron al Mac).
- `ltx-2.5-fast` (audio a video, 9:16) devolvió `account_limitation / workspace_limit` ("out of credits") con 237 de saldo. Causa probable: reserva el máximo de 20 s (260 cr).
- **Créditos para terminar el cap. 2:**
  - Plan A completo: ≈335.
  - Plan B, con más VO sobre tomas abiertas: ≈190.
  - En los dos casos hace falta un saldo de ≥260 antes de lanzar LTX.
