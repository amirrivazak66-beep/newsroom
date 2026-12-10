FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core fonts-noto-core && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir numpy==2.2.6 opencv-python-headless==4.12.0.88
WORKDIR /app
COPY radin_score.py render_dub.py pilot_web.py subtitle_pilot.py studio_words.py studio_subtitle_preview.py studio_async.py studio_original_bed.py ./
COPY radin-studio-watermark.png logo_gate.py studio_bed_job.py studio_bed_canary.py bench_original_bed_mdx.py ./
# Off by default. A build for a measured private canary explicitly opts in.
ARG STUDIO_ORIGINAL_BED_BUILD=0
RUN if [ "$STUDIO_ORIGINAL_BED_BUILD" = "1" ]; then \
    pip install --no-cache-dir 'psutil==7.2.2' && \
    python -m venv /app/mdx && \
    /app/mdx/bin/pip install --no-cache-dir 'numpy==2.3.5' 'scipy==1.17.0' 'onnxruntime==1.23.2' 'onnx==1.20.1' && \
    mkdir -p /app/models && \
    python -c "from urllib.request import urlretrieve; urlretrieve('https://github.com/TRvlvr/model_repo/releases/download/all_public_uvr_models/UVR_MDXNET_1_9703.onnx','/tmp/uvr.onnx')" && \
    /app/mdx/bin/python bench_original_bed_mdx.py prepare /tmp/uvr.onnx /app/models/mdx64.onnx && \
    rm /tmp/uvr.onnx && /app/mdx/bin/pip uninstall -y onnx; \
    fi
USER 65534:65534
CMD ["python", "/app/pilot_web.py"]
