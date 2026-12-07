/** Initializes the Firebase app instance and exports Authentication and Realtime Database clients. */
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

// Firebase client configuration for the Volunteer Safe project
const firebaseConfig = {
  apiKey: "AIzaSyACtDiFv0DjR-soibUqz_SD7epcHi51OmA",
  authDomain: "volunteer-app-b9c9a.firebaseapp.com",
  // Realtime Database is hosted in the asia-southeast1 region
  databaseURL: "https://volunteer-app-b9c9a-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "volunteer-app-b9c9a",
  storageBucket: "volunteer-app-b9c9a.firebasestorage.app",
  messagingSenderId: "704708006494",
  appId: "1:704708006494:web:bff447786ddafd21a6dacf",
  measurementId: "G-ZDEQ8MMEJB"
};

// Initialize Firebase once for the app
const app = initializeApp(firebaseConfig);

// Export Authentication and Realtime Database instances for screens and utilities
export const auth = getAuth(app);
export const database = getDatabase(app);
export default app;