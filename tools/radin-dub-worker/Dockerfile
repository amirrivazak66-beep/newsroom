FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY radin_score.py render_dub.py ./
USER 65534:65534
ENTRYPOINT ["python","/app/render_dub.py"]
