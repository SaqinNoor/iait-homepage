export const BRANCHES = ['Motijheel', 'Banasree', 'Mugda'];

export const CLASS_LEVELS = [3, 4, 5, 6, 7, 8, 9, 10];

export const INTERESTS = [
  'Graphics Designing',
  'Website Development',
  'Programming',
  'Robotics',
  'Video Editing',
  'Game Development',
  'Content Writing',
  'Presentation Design',
];

export const ROLL_PATTERN = /^\d{2}$/;
export const PHONE_PATTERN = /^01[3-9]\d{8}$/;

export const STATUSES = ['active', 'alumni', 'suspended'];

export const ROLES = ['member', 'admin'];

export const LIMITS = {
  fullName: 120,
  email: 254,
  section: 10,
  roll: 20,
  phone: 30,
  bio: 1000,
  passwordMin: 8,
  passwordMax: 72,
};

export const AVATAR_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const AVATAR_MAX_OUTPUT_BYTES = 100 * 1000;
export const AVATAR_SIZE = 512;
export const AVATAR_BUCKET = 'avatars';
export const SIGNED_AVATAR_TTL_SECONDS = 3600;
