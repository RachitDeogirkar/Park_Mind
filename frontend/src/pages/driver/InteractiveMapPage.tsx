import React from 'react';
import { ParkMindMap } from '@/maps/ParkMindMap';

export const InteractiveMapPage: React.FC = () => {
  return <ParkMindMap heightClass="h-[calc(100vh-7.5rem)] lg:h-[calc(100vh-3.5rem)]" />;
};
