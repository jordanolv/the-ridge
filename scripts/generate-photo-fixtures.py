"""Photos synthétiques des tests de Mes photos (src/features/member-photos/testing/fixtures/).

Structures de fichiers de téléphone (EXIF orienté avec GPS fictif, JPEG progressif, profil ICC, XMP, MPF façon
Ultra HDR, CMYK, PNG 16 bits, WebP VP8X avec EXIF, HEIC, AVIF) sur une image générée : aucune vraie photo.

    uv venv /tmp/photo-fixtures && VIRTUAL_ENV=/tmp/photo-fixtures uv pip install pillow pillow-heif
    /tmp/photo-fixtures/bin/python -I scripts/generate-photo-fixtures.py src/features/member-photos/testing/fixtures
"""
import random
import sys

import pillow_heif
from PIL import Image, ImageCms, ImageDraw, ImageFilter

pillow_heif.register_heif_opener()
out = sys.argv[1]
random.seed(298)


def scene(width, height, grain=0.06):
    image = Image.new('RGB', (width, height), (120, 170, 210))
    draw = ImageDraw.Draw(image)
    for _ in range(120):
        x, y, size = random.randrange(width), random.randrange(height), random.randrange(width // 30, width // 5)
        draw.ellipse((x, y, x + size, y + size), fill=tuple(random.randrange(256) for _ in range(3)))
    image = image.filter(ImageFilter.GaussianBlur(3))
    return Image.blend(image, Image.effect_noise((width, height), 24).convert('RGB'), grain) if grain else image


def phone_exif(orientation):
    exif = Image.Exif()
    exif[0x010F] = 'FictivePhone'
    exif[0x0110] = 'Model 0'
    exif[0x0112] = orientation
    exif[0x8825] = {1: 'N', 2: (45.0, 49.0, 58.0), 3: 'E', 4: (6.0, 51.0, 54.0)}
    return exif


XMP = b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' \
      b'<rdf:Description xmlns:tiff="http://ns.adobe.com/tiff/1.0/" tiff:Orientation="6"/></rdf:RDF></x:xmpmeta>'
SRGB = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()

landscape = scene(1200, 900)
landscape.save(f'{out}/phone-progressive-exif6.jpg', 'JPEG', quality=80, progressive=True, optimize=True,
               exif=phone_exif(6), icc_profile=SRGB, xmp=XMP)
landscape.save(f'{out}/phone-mpf-gainmap.jpg', 'MPO', quality=80, save_all=True,
               append_images=[landscape.resize((300, 225)).convert('L').convert('RGB')], exif=phone_exif(6))
scene(900, 700).convert('CMYK').save(f'{out}/cmyk.jpg', 'JPEG', quality=80)
scene(800, 600, grain=0).convert('I;16').save(f'{out}/gray-16bit.png', 'PNG')
scene(800, 600, grain=0).quantize(64, dither=Image.Dither.NONE).save(f'{out}/palette.png', 'PNG', transparency=0)
landscape.save(f'{out}/vp8x-exif6.webp', 'WEBP', quality=75, exif=phone_exif(6))
scene(640, 600, grain=0).convert('RGBA').save(f'{out}/lossless-alpha.webp', 'WEBP', lossless=True)
landscape.save(f'{out}/phone.heic', 'HEIF', quality=50, exif=phone_exif(6))
landscape.save(f'{out}/photo.avif', 'AVIF', quality=50)
