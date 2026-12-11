// Minimal SMTP sink for e2e: accepts any login, records each message as JSON lines.
import { SMTPServer } from 'smtp-server';
import { simpleParser } from 'mailparser';
import { appendFileSync } from 'node:fs';
const out = process.argv[2] || "/tmp/smtp-sink.jsonl";   // e2e.mjs reads this file
const server = new SMTPServer({
  authOptional: true, disabledCommands: ['STARTTLS'],
  onAuth(auth, s, cb) { cb(null, { user: auth.username }); },
  onData(stream, session, cb) {
    simpleParser(stream).then((m) => {
      appendFileSync(out, JSON.stringify({ from: m.from?.text, to: m.to?.text, bcc: session.envelope.rcptTo.map((r) => r.address),
        subject: m.subject, text: m.text, html: m.html, replyTo: m.replyTo?.text }) + '\n');
      cb();
    }).catch(cb);
  },
});
server.listen(2525, '127.0.0.1');
