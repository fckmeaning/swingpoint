# A test recording: a running clock, so a seek can be read back from the picture. blender -b -P scripts/clock.py -- out.mp4 seconds
import bpy, sys
out, secs = sys.argv[sys.argv.index('--') + 1:][:2]; secs = int(secs); s = bpy.context.scene
s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage, s.render.fps = 320, 180, 100, 2
s.frame_start, s.frame_end = 0, secs * 2 - 1
ed = s.sequence_editor_create(); strips = ed.strips if hasattr(ed, 'strips') else ed.sequences
for n in range(secs):
    k = dict(name=str(n), type='TEXT', channel=1, frame_start=n * 2)
    try: t = strips.new_effect(**k, length=2)
    except TypeError: t = strips.new_effect(**k, frame_end=n * 2 + 2)
    t.text = str(n); t.font_size = 60; t.location = (0.5, 0.5)
i = s.render.image_settings
if hasattr(i, 'media_type'): i.media_type = 'VIDEO'
i.file_format = 'FFMPEG'; s.render.ffmpeg.format = 'MPEG4'; s.render.ffmpeg.codec = 'H264'; s.render.filepath = out
bpy.ops.render.render(animation=True)
