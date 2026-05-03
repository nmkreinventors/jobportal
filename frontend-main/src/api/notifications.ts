import client from './client';
import { Notification } from '../types';

export async function getNotifications(): Promise<Notification[]> {
  const res = await client.get<Notification[]>('/notifications');
  return res.data;
}
