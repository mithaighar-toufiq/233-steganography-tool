# 233 Steganography Tool

Project 233 · Cybersecurity · Built by MITHAIGHAR TOUFIQ

Hide a text message inside the least significant bits (LSB) of an image and
extract it again — a classic, defensive/educational demo of how steganography
works and why it is hiding, not encryption.

## Features

- Generate a sample cover image on a canvas, or upload your own image
  (read locally with FileReader, scaled to max 1000 px per side).
- Encode: message is converted to UTF-8 bytes, prefixed with a 4-byte
  big-endian length header, and written bit by bit (MSB first) into the
  R, G, B least significant bits of each pixel. Alpha is untouched.
- Capacity check before encoding: `floor(width * height * 3 / 8) - 4` bytes,
  with a live byte counter and fit indicator.
- Decode: reads the length header, validates it against capacity, then
  recovers exactly that many bytes and decodes them as UTF-8.
- Download the encoded image as PNG (JPEG re-saving destroys the LSBs).
- Clear errors for: no image, empty message, message too long, no hidden
  message / corrupt header, non-image upload, canvas unavailable.

## How to use

Open `index.html` in any browser (works offline from `file://`).
Generate a sample, type a message, click Encode, then Decode to see the
roundtrip. Download the PNG, re-upload it in step 1, and decode again to
prove the message survives in the file.

## Honest limits

- LSB steganography is not encryption. Anyone who knows the scheme can
  extract the text. Encrypt first if secrecy matters.
- The hidden data does not survive JPEG compression, resizing, cropping or
  most social-media re-uploads.
- Statistical steganalysis can detect LSB embedding in many images.

## Safety

For learning and your own images/systems only. Never use this to hide data
in, or extract data from, systems or files you do not own or have explicit
permission to test. No network calls are made; everything stays in your
browser.

Built by MITHAIGHAR TOUFIQ
