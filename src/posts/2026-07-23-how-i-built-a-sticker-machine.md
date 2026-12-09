---
title: How I Built a Sticker Machine
description: I built a little app that turns a typed or spoken idea into a black-and-white sticker you can color in.
date: 2026-07-23T21:30:00-05:00
draft: false
permalink: /articles/how-i-built-a-sticker-machine/index.html
discover:
  image: /assets/og-images/how-i-built-a-sticker-machine-preview.png
  imageAlt: How I Built a Sticker Machine
related:
  - title: How I Started Moving Off Google
    url: /articles/how-i-started-moving-off-google/
  - title: It is 2026 and I’m learning Ruby on Rails
    url: /articles/it-is-2026-and-im-learning-ruby-on-rails/
---

I built a little app that turns a typed or spoken idea into a black-and-white sticker you can color in. The idea came from Wes Bos's sticker-dream. I tested it end to end from an iPhone and real stickers came out, which felt pretty awesome.

You can type an idea or hold a button on a phone connected to the same Wi-Fi and say something like "a happy sun." Let go, check the preview, and a Phomemo PM-241BT prints it as a 4-by-6-inch adhesive label.

## What I used

I kept it to one Flask app and one HTML page with plain JavaScript. I used Gemini for the voice input and image generation, Pillow to keep the artwork black and white, and CUPS to send it to the printer.

Believe it or not, the printer was the easy part. The PM-241BT was already set up as a CUPS queue on my Mac, so I never had to reverse-engineer USB. The first prints still clipped sun rays at the edges, so I padded the artwork with a little white margin before sending it. After that, the stickers looked right.

## What tripped me up

I had to enable billing before Gemini would generate an image, and I needed HTTPS before the browser on my phone would let the app use the mic. Being on the same Wi-Fi wasn't enough.

When I asked for a character by name, I usually got a generic stand-in. I got better results when I described what I wanted it to look like.
