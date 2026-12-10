// Support inbox · Test input — a sample enquiry in the Gmail trigger's shape, used only by "Run test".
return [
  { json: { id: 'test-msg-1', threadId: 'test-thread-1', subject: 'Question about the AI course for managers',
    from: { value: [{ address: 'priya.manager@example.com', name: 'Priya Sharma' }], text: 'Priya Sharma <priya.manager@example.com>' },
    headers: {}, labelIds: ['INBOX', 'UNREAD', 'CATEGORY_PERSONAL'],
    text: 'Hello, I lead a team of 12 in operations. Is the AI for Non-Technical Executives course suitable if I have no coding background? When is the next batch, and what does it cost?\n\nThanks, Priya' } },
  { json: { id: 'test-msg-2', threadId: 'test-thread-2', subject: 'Your weekly digest',
    from: { value: [{ address: 'no-reply@example.com', name: 'Example' }] }, headers: { 'list-unsubscribe': '<mailto:x@example.com>' },
    labelIds: ['INBOX', 'CATEGORY_UPDATES'], text: 'Digest…' } },
];
