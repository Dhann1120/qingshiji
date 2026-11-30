# 第三方组件

拍照识别完全在浏览器本地运行，用到以下组件：

- **MobileCLIP-S0 图像模型**（`mobileclip_s0_vision_fp16.onnx`）
  来源：Apple ml-mobileclip，ONNX 版本来自 Hugging Face `Xenova/mobileclip_s0`。
  按原样再分发，许可证全文见 `LICENSE-mobileclip.txt`。
- **ONNX Runtime Web**（`ort.wasm.min.js`、`ort-wasm-simd-threaded.*`）
  来源：Microsoft onnxruntime-web 1.31.1，MIT 许可证。
- **food-embeddings.json**：用 MobileCLIP-S0 文本模型对本项目食物库预先计算的文字特征。
