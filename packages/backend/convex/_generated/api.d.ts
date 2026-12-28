/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as AppleNative from "../AppleNative.js";
import type * as ResendOTP from "../ResendOTP.js";
import type * as analytics from "../analytics.js";
import type * as auth from "../auth.js";
import type * as authOtpLocale from "../authOtpLocale.js";
import type * as authV2 from "../authV2.js";
import type * as categories from "../categories.js";
import type * as crons from "../crons.js";
import type * as events from "../events.js";
import type * as expenses from "../expenses.js";
import type * as files from "../files.js";
import type * as http from "../http.js";
import type * as listItems from "../listItems.js";
import type * as lists from "../lists.js";
import type * as migrations from "../migrations.js";
import type * as model_account from "../model/account.js";
import type * as model_allowedAppSchemes from "../model/allowedAppSchemes.js";
import type * as model_allowedWebOrigins from "../model/allowedWebOrigins.js";
import type * as model_analytics from "../model/analytics.js";
import type * as model_auth from "../model/auth.js";
import type * as model_authI18n from "../model/authI18n.js";
import type * as model_blobs from "../model/blobs.js";
import type * as model_categories from "../model/categories.js";
import type * as model_colors from "../model/colors.js";
import type * as model_eventLinks from "../model/eventLinks.js";
import type * as model_expenseOperations from "../model/expenseOperations.js";
import type * as model_expenses from "../model/expenses.js";
import type * as model_fileUrls from "../model/fileUrls.js";
import type * as model_ics from "../model/ics.js";
import type * as model_lists from "../model/lists.js";
import type * as model_notificationTarget from "../model/notificationTarget.js";
import type * as model_notify from "../model/notify.js";
import type * as model_pdfThumbnail from "../model/pdfThumbnail.js";
import type * as model_permissions from "../model/permissions.js";
import type * as model_projectActivity from "../model/projectActivity.js";
import type * as model_pushI18n from "../model/pushI18n.js";
import type * as model_secretSantas from "../model/secretSantas.js";
import type * as model_tasks from "../model/tasks.js";
import type * as noteEditLocks from "../noteEditLocks.js";
import type * as notes from "../notes.js";
import type * as notifications from "../notifications.js";
import type * as pdfThumbnails from "../pdfThumbnails.js";
import type * as projects from "../projects.js";
import type * as push from "../push.js";
import type * as pushTokens from "../pushTokens.js";
import type * as reviewOtp from "../reviewOtp.js";
import type * as secretSantas from "../secretSantas.js";
import type * as seed from "../seed.js";
import type * as tasks from "../tasks.js";
import type * as templates from "../templates.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  AppleNative: typeof AppleNative;
  ResendOTP: typeof ResendOTP;
  analytics: typeof analytics;
  auth: typeof auth;
  authOtpLocale: typeof authOtpLocale;
  authV2: typeof authV2;
  categories: typeof categories;
  crons: typeof crons;
  events: typeof events;
  expenses: typeof expenses;
  files: typeof files;
  http: typeof http;
  listItems: typeof listItems;
  lists: typeof lists;
  migrations: typeof migrations;
  "model/account": typeof model_account;
  "model/allowedAppSchemes": typeof model_allowedAppSchemes;
  "model/allowedWebOrigins": typeof model_allowedWebOrigins;
  "model/analytics": typeof model_analytics;
  "model/auth": typeof model_auth;
  "model/authI18n": typeof model_authI18n;
  "model/blobs": typeof model_blobs;
  "model/categories": typeof model_categories;
  "model/colors": typeof model_colors;
  "model/eventLinks": typeof model_eventLinks;
  "model/expenseOperations": typeof model_expenseOperations;
  "model/expenses": typeof model_expenses;
  "model/fileUrls": typeof model_fileUrls;
  "model/ics": typeof model_ics;
  "model/lists": typeof model_lists;
  "model/notificationTarget": typeof model_notificationTarget;
  "model/notify": typeof model_notify;
  "model/pdfThumbnail": typeof model_pdfThumbnail;
  "model/permissions": typeof model_permissions;
  "model/projectActivity": typeof model_projectActivity;
  "model/pushI18n": typeof model_pushI18n;
  "model/secretSantas": typeof model_secretSantas;
  "model/tasks": typeof model_tasks;
  noteEditLocks: typeof noteEditLocks;
  notes: typeof notes;
  notifications: typeof notifications;
  pdfThumbnails: typeof pdfThumbnails;
  projects: typeof projects;
  push: typeof push;
  pushTokens: typeof pushTokens;
  reviewOtp: typeof reviewOtp;
  secretSantas: typeof secretSantas;
  seed: typeof seed;
  tasks: typeof tasks;
  templates: typeof templates;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth-v2/_generated/component.js").ComponentApi<"auth">;
};
