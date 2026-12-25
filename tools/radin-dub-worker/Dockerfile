FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core fonts-noto-core tesseract-ocr tesseract-ocr-eng tesseract-ocr-fas && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir numpy==2.2.6 opencv-python-headless==4.12.0.88 scipy==1.17.0 Pillow==13.0.0
WORKDIR /app
COPY radin_score.py render_dub.py pilot_web.py subtitle_pilot.py studio_words.py studio_subtitle_preview.py studio_async.py ./
COPY radin-studio-watermark.png logo_gate.py promo_clean.py ./
USER 65534:65534
CMD ["python", "/app/pilot_web.py"]
