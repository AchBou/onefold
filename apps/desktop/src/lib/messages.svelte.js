// The two message lines a screen shows: an error (red) and a notice (green).
// One instance is shared by a screen's stores, so any of them can report something.
export class Messages {
  error = $state('');
  notice = $state('');

  clear() {
    this.error = '';
    this.notice = '';
  }
}
