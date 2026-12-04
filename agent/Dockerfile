FROM python:3.11-slim
WORKDIR /app
RUN pip install --no-cache-dir google-adk==2.11.0
RUN pip install --no-cache-dir livekit-agents==1.9.1 livekit-plugins-google || true
RUN python -c "import google.adk, livekit.agents, livekit.plugins.google; print('deps ok')"
COPY . .
CMD ["python", "livekit_worker.py", "start"]
