// Saved games keep the original question deck. Apply the corrected reveal to
// the old coffee-cat card without restarting an evening already in progress.
export function currentQuestion(question) {
  if (question?.sourceId !== 'Q007' || question.image !== '/media/coffee-cat.webp') return question;
  return {
    ...question,
    answerText: 'Да, это было',
    image: '/media/coffee-cat.jpg',
    context: undefined,
    quip: undefined,
    date: undefined,
    imageCaption: undefined,
  };
}
