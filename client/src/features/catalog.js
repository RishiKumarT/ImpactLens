import { Box, Database, Globe, HardDrive, ListOrdered, Monitor, RadioTower, Server, Zap } from 'lucide-react';

export const componentTypes = {
  MICROSERVICE: { label: 'Microservice', icon: Server },
  DATABASE: { label: 'Database', icon: Database },
  API_GATEWAY: { label: 'API gateway', icon: RadioTower },
  FRONTEND: { label: 'Frontend', icon: Monitor },
  EXTERNAL_API: { label: 'External API', icon: Globe },
  MESSAGE_QUEUE: { label: 'Message queue', icon: ListOrdered },
  CACHE: { label: 'Cache', icon: Zap },
  INFRASTRUCTURE: { label: 'Infrastructure', icon: HardDrive },
  OTHER: { label: 'Other', icon: Box },
};

export const criticalityLabels = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' };
export const typeOptions = Object.entries(componentTypes).map(([value, { label }]) => ({ value, label }));
export const criticalityOptions = Object.entries(criticalityLabels).map(([value, label]) => ({ value, label }));
