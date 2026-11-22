import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: "AIzaSyACtDiFv0DjR-soibUqz_SD7epcHi51OmA",
  authDomain: "volunteer-app-b9c9a.firebaseapp.com",
  databaseURL: "https://volunteer-app-b9c9a-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "volunteer-app-b9c9a",
  storageBucket: "volunteer-app-b9c9a.firebasestorage.app",
  messagingSenderId: "704708006494",
  appId: "1:704708006494:web:bff447786ddafd21a6dacf",
  measurementId: "G-ZDEQ8MMEJB"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const database = getDatabase(app);
export default app;
