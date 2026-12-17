import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { recordSecurityAuditEvent } from '../authorization/utils/authorization.utils';
import { passwordService } from '../modules/auth/services/password.service';
import {
  isValidEmail,
  normalizeEmail,
  validatePasswordStrength,
} from '../modules/auth/validators/auth.validator';
import { UserModel } from '../modules/users/models/user.model';
import {
  isValidMobileNumber,
  normalizeMobileNumber,
} from '../modules/users/validators/user.validator';
import { databaseService } from '../services/database.service';
import { logger } from '../utils/logger.util';

const LOG_CONTEXT = 'BootstrapSuperAdmin';

async function resolveInput(envKey: string, promptLabel: string): Promise<string> {
  const envVal = process.env[envKey]?.trim();
  if (envVal) {
    return envVal;
  }

  if (!process.stdin.isTTY) {
    throw new Error(
      `Missing ${envKey}. Provide ${envKey} via environment variable when running non-interactively.`,
    );
  }

  const rl = readline.createInterface({ input, output });
  try {
    const answer = await rl.question(`${promptLabel}: `);
    return answer.trim();
  } finally {
    rl.close();
  }
}

export async function runSuperAdminBootstrap(manageDbConnection = true): Promise<string> {
  if (manageDbConnection) {
    await databaseService.connect();
  }

  try {
    const existingCount = await UserModel.countDocuments({ roles: 'super_admin' }).exec();
    if (existingCount > 0) {
      throw new Error(
        'Bootstrap blocked: a super_admin account already exists. One-time bootstrap is permanently disabled after initialization.',
      );
    }

    const firstName = await resolveInput(
      'BOOTSTRAP_SUPER_ADMIN_FIRST_NAME',
      'Super Admin First Name',
    );
    const lastName = await resolveInput('BOOTSTRAP_SUPER_ADMIN_LAST_NAME', 'Super Admin Last Name');
    const rawEmail = await resolveInput('BOOTSTRAP_SUPER_ADMIN_EMAIL', 'Super Admin Email');
    const rawMobile = await resolveInput(
      'BOOTSTRAP_SUPER_ADMIN_MOBILE',
      'Super Admin Mobile (+country code)',
    );
    const password = await resolveInput('BOOTSTRAP_SUPER_ADMIN_PASSWORD', 'Super Admin Password');

    const email = normalizeEmail(rawEmail);
    const mobileNumber = normalizeMobileNumber(rawMobile);

    if (firstName.length < 2 || lastName.length < 2) {
      throw new Error('First name and last name must be at least 2 characters.');
    }
    if (!isValidEmail(email)) {
      throw new Error('Invalid BOOTSTRAP_SUPER_ADMIN_EMAIL format.');
    }
    if (!isValidMobileNumber(mobileNumber)) {
      throw new Error('Invalid BOOTSTRAP_SUPER_ADMIN_MOBILE format.');
    }
    const pwdErrors = validatePasswordStrength(password);
    if (pwdErrors.length > 0) {
      throw new Error(pwdErrors.map((e) => e.message).join('; '));
    }

    const duplicate = await UserModel.findOne({
      $or: [{ email }, { mobileNumber }],
    })
      .lean()
      .exec();
    if (duplicate) {
      throw new Error('An account with the bootstrap email or mobile number already exists.');
    }

    const passwordHash = await passwordService.hashPassword(password);
    const created = await UserModel.create({
      firstName,
      lastName,
      email,
      mobileNumber,
      passwordHash,
      roles: ['super_admin'],
      authorizationVersion: 1,
      accountStatus: 'active',
      emailVerified: true,
      mobileVerified: true,
      activatedAt: new Date(),
      lastActivityAt: new Date(),
    });

    await recordSecurityAuditEvent(null, {
      eventType: 'super_admin_bootstrap',
      actorUserId: created._id.toString(),
      action: 'bootstrap:super_admin',
      targetResource: `user:${created._id.toString()}`,
      outcome: 'success',
      reason: 'Initial one-time super_admin account bootstrapped',
    });

    logger.info(LOG_CONTEXT, `Initial super_admin account created (id=${created._id.toString()}).`);
    return created._id.toString();
  } finally {
    if (manageDbConnection) {
      await databaseService.disconnect();
    }
  }
}

if (require.main === module) {
  runSuperAdminBootstrap().catch((error: unknown) => {
    logger.error(LOG_CONTEXT, 'Super-admin bootstrap aborted', error);
    process.exit(1);
  });
}
