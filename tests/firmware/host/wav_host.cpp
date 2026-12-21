// Host-side check of how much of a stored WAV the speaker plays.
// Usage: wav_host <file>  → prints the number of bytes to play (0 if the file isn't 16 kHz mono 16-bit PCM).
#include <cstdio>
#include <vector>
#include "wav_core.h"

int main(int argc, char** argv) {
  if (argc < 2) return 2;
  FILE* f = fopen(argv[1], "rb");
  if (!f) return 2;
  std::vector<uint8_t> buf;
  int c;
  while ((c = fgetc(f)) != EOF) buf.push_back((uint8_t)c);
  fclose(f);
  // Like play_file: only the first WAV_HEAD_BYTES are read to find the header; the file's real size is known.
  size_t got = buf.size() < WAV_HEAD_BYTES ? buf.size() : WAV_HEAD_BYTES;
  size_t at = 0;
  printf("%zu\n", wav_file_play_length(buf.data(), got, buf.size(), &at));
  return 0;
}
