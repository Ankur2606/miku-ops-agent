"""Smoke test: dispatch the miku agent to a fresh room, join as a client, count agent audio frames."""
import asyncio, os, time
from livekit import api, rtc

async def main():
    room_name = f"smoke-{int(time.time())}"
    url = os.environ["LIVEKIT_URL"]
    tok = (api.AccessToken().with_identity("tester").with_grants(api.VideoGrants(room_join=True, room=room_name))
           .with_room_config(api.RoomConfiguration(agents=[api.RoomAgentDispatch(agent_name="miku")])).to_jwt())
    room = rtc.Room(); frames = 0; names = []
    @room.on("track_subscribed")
    def on_track(track, pub, p):
        names.append(p.identity)
        if track.kind == rtc.TrackKind.KIND_AUDIO:
            async def pump():
                nonlocal frames
                async for _ in rtc.AudioStream(track): frames += 1
            asyncio.ensure_future(pump())
    await room.connect(url, tok)
    for _ in range(30):
        await asyncio.sleep(1)
        if frames > 50: break
    print("agent participants:", names, "audio frames:", frames)
    await room.disconnect()
asyncio.run(main())
