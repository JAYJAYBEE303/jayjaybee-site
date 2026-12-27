"""Previews only: a folder of 0000.png ... -> H.264 MP4 with the encoder inside Blender, so nothing has to be installed.
  blender -b --factory-startup --python-exit-code 1 --python encode.py -- <folder> <out.mp4> [fps] [PERC_LOSSLESS | HIGH | MEDIUM | <kb/s>]
The final film needs two-pass x264 with aq-mode 3, which Blender does not offer."""
import glob, os, struct, sys
import bpy


def faststart(f):
    """Puts the index (moov) in front of the pictures, so that a browser can start before it has the whole file."""
    b = open(f, "rb").read(); at, o = {}, 0
    while o < len(b): n, k = struct.unpack(">I4s", b[o:o + 8]); at[k] = (o, n); o += n
    (m, n), (d, _) = at[b"moov"], at[b"mdat"]
    if m < d: return
    moov = bytearray(b[m:m + n]); i = moov.find(b"stco"); assert i > 0 and b"co64" not in moov and moov.count(b"stco") == 1
    for j in range(struct.unpack(">I", moov[i + 8:i + 12])[0]): p = i + 12 + 4 * j; moov[p:p + 4] = struct.pack(">I", struct.unpack(">I", moov[p:p + 4])[0] + n)
    open(f, "wb").write(b[:d] + moov + b[d:m] + b[m + n:])


d, out = map(os.path.abspath, sys.argv[sys.argv.index("--") + 1:][:2]); rest = sys.argv[sys.argv.index("--") + 3:]; fps = int(rest[0]) if rest else 30
names = sorted(os.path.basename(f) for f in glob.glob(os.path.join(d, "[0-9]*.png"))); sc = bpy.context.scene; r = sc.render
w, h = bpy.data.images.load(os.path.join(d, names[0])).size
strips = sc.sequence_editor_create().strips
s = strips.new_image("film", os.path.join(d, names[0]), channel=1, frame_start=1)
for n in names[1:]: s.elements.append(n)
s.frame_final_duration = len(names); sc.frame_start, sc.frame_end = 1, len(names)
r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps, r.use_sequencer = w, h, 100, fps, True
sc.view_settings.view_transform = "Standard"; sc.sequencer_colorspace_settings.name = "sRGB"
if hasattr(r.image_settings, "media_type"): r.image_settings.media_type = "VIDEO"
# the phone film gets the preset with fewer reference frames: it keeps to H.264 level 4.2, which cheaper phones can play
rate = int(rest[1]) if len(rest) > 1 and rest[1].isdigit() else 0; r.image_settings.file_format = "FFMPEG"; f = r.ffmpeg; f.format, f.codec, f.constant_rate_factor, f.ffmpeg_preset, f.gopsize = "MPEG4", "H264", "NONE" if rate else rest[1] if len(rest) > 1 else "PERC_LOSSLESS", "GOOD" if h > w else "BEST", 5 * fps
if rate: f.video_bitrate, f.minrate, f.maxrate, f.buffersize = rate, 0, 4 * rate, 8 * rate
r.filepath = out; r.use_file_extension = False; bpy.ops.render.render(animation=True); faststart(out); print("ENCODED", out, len(names), "frames", os.path.getsize(out))
