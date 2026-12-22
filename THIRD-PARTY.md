# Third-party files

Everything in `vendor/` was made by others, except `trim.mjs`.

| File | From | License |
| --- | --- | --- |
| `mediabunny.js` | [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8, unchanged | [MPL-2.0](vendor/licenses/mediabunny.txt) |
| `transformers.js` | [Transformers.js](https://github.com/huggingface/transformers.js) 4.3.2, cut down to its Whisper model by [trim.mjs](vendor/trim.mjs) | [Apache-2.0](vendor/licenses/transformers.js.txt) |
| `ort.js`, `ort-wasm-simd-threaded.*` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime), unchanged | [MIT](vendor/licenses/onnxruntime.txt) |
| `whisper-base.en/` | [Whisper base.en](https://huggingface.co/openai/whisper-base.en) by OpenAI, converted by [onnx-community](https://huggingface.co/onnx-community/whisper-base.en_timestamped) | [Apache-2.0](vendor/licenses/transformers.js.txt) |
| `gabarito.woff2` | [Gabarito](https://github.com/naipefoundry/gabarito) | [OFL-1.1](vendor/licenses/gabarito.txt) |

`test/talk.wav` was made for this project with a computer voice.