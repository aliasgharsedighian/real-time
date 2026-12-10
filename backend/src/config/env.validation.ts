import * as Joi from 'joi';

export const validateEnv = (config: Record<string, any>) => {
  const originList = Joi.string()
    .trim()
    .min(1)
    .custom((value: string, helpers) => {
      const valid = value.split(',').every((entry) => {
        const candidate = entry.trim();
        try {
          const url = new URL(candidate);
          return (
            url.origin === candidate &&
            (url.protocol === 'https:' ||
              (config.NODE_ENV !== 'production' && url.protocol === 'http:'))
          );
        } catch {
          return false;
        }
      });
      return valid
        ? value
        : helpers.message({
            custom:
              'BROWSER_ORIGINS must contain exact origins (HTTPS in production)',
          });
    });
  const schema = Joi.object({
    PORT: Joi.number().default(3334),
    DB_NAME: Joi.string().required(),
    DB_HOST: Joi.string().required(),
    DB_PORT: Joi.number().default(5432),
    DB_USERNAME: Joi.string().required(),
    DB_PASSWORD: Joi.string().required(),
    POSTGRES_DATABASE_URL: Joi.string().required(),
    JWT_SECRET: Joi.when('NODE_ENV', {
      is: 'production',
      then: Joi.string().min(32).required(),
      otherwise: Joi.string().required(),
    }),
    BROWSER_ORIGINS: Joi.when('NODE_ENV', {
      is: 'production',
      then: originList.required(),
      otherwise: originList,
    }),
    PHONE_OTP_KEY: Joi.string().pattern(/^[a-fA-F0-9]{64}$/),
    TRUST_LOOPBACK_PROXY: Joi.boolean(),
    NODE_ENV: Joi.string(),
  });

  const { error, value } = schema.validate(config, {
    allowUnknown: true,
    abortEarly: false,
  });

  if (error) {
    throw new Error(`❌ Environment validation error: ${error.message}`);
  }

  return value;
};
