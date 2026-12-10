// Root
const root = 'realtime';

// Api Versions
const v1 = 'api/v1';

export const routesV1 = {
  version: v1,
  auth: {
    signin: `auth/signin`,
    signup: `auth/signup`,
    userInfo: `auth/user-info`,
    deleteAccount: `auth/account`,
    requestOtp: `auth/request-otp`,
    verifyOtp: `auth/verify-otp`,
    phonePasswordLogin: `auth/phone/password/login`,
    phonePasswordComplete: `auth/phone/password/complete`,
    changePassword: `auth/password`,
    refreshToken: `auth/refresh-token`,
    logout: `auth/logout`,
    sessions: `auth/sessions`,
    session: `auth/sessions/:id`,
  },
  search: {
    searchContact: `${root}/search-user`,
  },
  user: {
    findUserById: `${root}/user/:id`,
    updateProfile: `auth/update-profile`,
    completeProfile: `auth/profile/details`,
    updateUser: `auth/update-user/:id`,
  },
  googleAuth: {
    googleAuth: `${root}/google`,
    googleRedirectUrl: `${root}/google/redirect`,
  },
  polling: {
    message: `${root}/polling`,
    createChat: `${root}/polling/create-chat`,
    getChatContentById: `${root}/polling/:id`,
    getChatIdUnreadMessage: `${root}/polling/unread/:id`,
  },
};
