// Questions asked in the terminal by the deploy and passphrase scripts.
import readline from 'node:readline';
import { normalizePassphrase } from '../../src/auth/passphrase-hash.mjs';

/** Asks a question and returns the answer, trimmed. An empty answer gives `fallback`. */
export function ask(question, fallback = '') {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim() || fallback);
    });
  });
}

/** Asks a question without showing what is typed (for the passphrase). */
export function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Run this in an interactive terminal so the passphrase can be typed hidden.'));
      return;
    }

    // Print the prompt ourselves, then mute readline so typed characters are not echoed.
    process.stdout.write(question);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = () => {};
    rl.question('', (answer) => {
      process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
  });
}

/**
 * Asks for a new passphrase twice, and warns about short ones.
 * Returns the passphrase as typed; only its hash is ever stored.
 */
export async function askNewPassphrase() {
  const first = await askHidden('New passphrase: ');
  const second = await askHidden('Repeat passphrase: ');

  const normalized = normalizePassphrase(first);
  if (!normalized) {
    throw new Error('Passphrase is empty.');
  }
  if (normalized !== normalizePassphrase(second)) {
    throw new Error('The two entries do not match.');
  }

  const words = normalized.split(' ').length;
  if (words < 4 && normalized.length < 16) {
    console.warn('\nThis passphrase looks short. Four or more random words are recommended,');
    console.warn('e.g. "velvet lantern orbit pickle".');
    const answer = (await ask('Use it anyway? (y/N) ')).toLowerCase();
    if (answer !== 'y' && answer !== 'yes') {
      throw new Error('Cancelled.');
    }
  }

  console.log('Note: case, extra spaces and leading/trailing spaces are ignored when you type it.');
  return first;
}
