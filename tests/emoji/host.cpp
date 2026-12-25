// emoji_core.h on the host. Usage: host <text> : prints the pictures' places and the words
#include <cstdio>
#include "emoji_core.h"
int main(int argc, char** argv) {
  if (argc < 2) return 2;
  uint8_t arts[EMOJI_SHOWN];
  char words[argc > 2 ? 12 : 160];
  const int n = emojiSplit(argv[1], arts, words, sizeof(words));
  for (int i = 0; i < n; i++) printf("%d,", arts[i]);
  printf("|%s", words);
  (void)drawEmoji;
}
