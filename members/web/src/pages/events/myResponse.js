/**
 * Présences telles qu'elles seront une fois ma réponse enregistrée (affichées hors ligne, en attendant l'envoi) ;
 * sans `data`, ma réponse est retirée.
 */
export const withMyResponse = (responses, me, data) => {
  const others = (list) => list.filter((p) => p.userId !== me.id);
  const person = {
    userId: me.id,
    displayName: me.displayName,
    firstName: me.firstName,
    lastName: me.lastName,
    nickname: me.nickname,
    avatarPath: me.avatarPath,
    pupitre: data?.pupitre ?? null,
    accompanies: Boolean(data?.accompanies),
    comment: data?.comment || null,
  };
  const present = others(responses.present);
  const accompanists = others(responses.accompanists);
  const absent = others(responses.absent);
  if (data?.answer === "present") (person.accompanies ? accompanists : present).push(person);
  if (data?.answer === "absent") absent.push(person);
  return {
    ...responses,
    present,
    accompanists,
    absent,
    byPupitre: Object.fromEntries(
      Object.keys(responses.byPupitre).map((k) => [k, present.filter((p) => p.pupitre === k).length]),
    ),
    mine: data
      ? { answer: data.answer, pupitre: person.pupitre, accompanies: person.accompanies, comment: person.comment }
      : null,
  };
};
