# remove background noise from audio
# we can use ffmpeg's afftdn filter to remove background noise from audio
# https://ffmpeg.org/ffmpeg-filters.html#afftdn
# example command:
# ffmpeg -i input.opus -af afftdn output.opus
# we can also use noise profile to remove specific background noise
# example command:
# ffmpeg -i input.opus -af afftdn=nf=-25 output.opus
# enhance audio with audio enhancement model
