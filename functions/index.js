const { initializeApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { onValueWritten } = require('firebase-functions/v2/database');

initializeApp();

exports.refreshDashboardStats = onValueWritten('/volunteers/{uid}', async () => {
  const snapshot = await getDatabase().ref('/volunteers').get();
  const volunteers = snapshot.val() || {};
  const stats = {
    totalCount: 0,
    helpingVolunteersCount: 0,
    onShiftCount: 0,
    onBreakCount: 0,
  };

  for (const [uid, volunteer] of Object.entries(volunteers)) {
    if (!volunteer || volunteer.uid !== uid) continue;
    const shiftStatus = volunteer.shiftStatus || (volunteer.onShift === false ? 'OFF_SHIFT' : 'ON_SHIFT');
    stats.totalCount += 1;
    if (shiftStatus === 'ON_SHIFT') stats.onShiftCount += 1;
    if (shiftStatus === 'ON_BREAK') stats.onBreakCount += 1;
    if (shiftStatus === 'ON_SHIFT' && volunteer.status === 'Helping') stats.helpingVolunteersCount += 1;
  }

  await getDatabase().ref('/stats').set(stats);
});
