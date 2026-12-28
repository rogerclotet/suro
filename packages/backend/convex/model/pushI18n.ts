import { type EventTimes, formatEventSchedule } from "domain/events";

/**
 * Server-rendered push copy. The OS shows a push notification while the app is
 * backgrounded, so the body must be localized here (per the recipient's stored
 * `locale`) rather than on the client. This is a small embedded subset of the
 * mobile `notifications` namespace — keep these keys in sync with
 * apps/mobile/src/i18n/messages/*.json.
 */
type Locale = "ca" | "es" | "en";

const MESSAGES: Record<string, Record<Locale, string>> = {
  event_created: {
    en: "New event: {name}",
    ca: "Nou esdeveniment: {name}",
    es: "Nuevo evento: {name}",
  },
  list_created: {
    en: "New list: {name}",
    ca: "Nova llista: {name}",
    es: "Nueva lista: {name}",
  },
  note_created: {
    en: "New note: {name}",
    ca: "Nova nota: {name}",
    es: "Nueva nota: {name}",
  },
  template_created: {
    en: "New template: {name}",
    ca: "Nova plantilla: {name}",
    es: "Nueva plantilla: {name}",
  },
  file_uploaded: {
    en: "File {name} added",
    ca: "Fitxer {name} afegit",
    es: "Archivo {name} añadido",
  },
  member_joined: {
    en: "{userName} joined the group",
    ca: "{userName} s'ha unit al grup",
    es: "{userName} se ha unido al grupo",
  },
  member_left: {
    en: "{userName} left the group",
    ca: "{userName} ha deixat el grup",
    es: "{userName} ha dejado el grupo",
  },
  pot_created: {
    en: "New pot created: {name}",
    ca: "Nou pot creat: {name}",
    es: "Nuevo bote creado: {name}",
  },
  spending_created: {
    en: "New expense: {amount}€",
    ca: "Nova despesa: {amount}€",
    es: "Nuevo gasto: {amount}€",
  },
  spending_created_with_description: {
    en: "New expense: {description} ({amount}€)",
    ca: "Nova despesa: {description} ({amount}€)",
    es: "Nuevo gasto: {description} ({amount}€)",
  },
  task_assigned: {
    en: "Task assigned: {name}",
    ca: "Tasca assignada: {name}",
    es: "Tarea asignada: {name}",
  },
  secret_santa_created: {
    en: "You're taking part in the Secret Santa: {name}",
    ca: "Participes a l'Amic Invisible: {name}",
    es: "Participas en el Amigo Invisible: {name}",
  },
  secret_santa_started: {
    en: "The Secret Santa draw has been completed",
    ca: "S'ha realitzat el sorteig de l'Amic Invisible",
    es: "Se ha realizado el sorteo del Amigo Invisible",
  },
  task_due: {
    en: "Task due: {name}",
    ca: "Tasca per fer: {name}",
    es: "Tarea pendiente: {name}",
  },
};

function normalizeLocale(locale: string): Locale {
  return locale === "es" ? "es" : locale === "en" ? "en" : "ca";
}

export function localizeNotification(
  key: string,
  params: Record<string, string>,
  locale: string,
  timeZone?: string,
): string {
  const language = normalizeLocale(locale);
  const template = MESSAGES[key]?.[language];
  if (template === undefined) {
    return params.name ?? params.description ?? params.userName ?? "";
  }
  if (key === "file_uploaded" && params.parentName) {
    return {
      en: `${params.name} added to ${params.parentName}`,
      ca: `S’ha afegit ${params.name} a ${params.parentName}`,
      es: `Se ha añadido ${params.name} a ${params.parentName}`,
    }[language];
  }
  const body = template.replace(/\{(\w+)\}/g, (_, name) => params[name] ?? "");
  if (params.actor && (key === "note_created" || key === "list_created"))
    return `${params.actor} · ${body}`;
  if (params.potName && key.startsWith("spending_created"))
    return `${body} · ${params.potName}`;
  if (key !== "task_assigned" && key !== "task_due") return body;
  const parts = [body, params.listName];
  if (params.dueAt) {
    const allDay = params.dueAllDay === "true";
    const zone = allDay ? "UTC" : validZone(timeZone);
    const date = new Date(Number(params.dueAt));
    if (Number.isFinite(date.getTime())) {
      const due = new Intl.DateTimeFormat(language, {
        timeZone: zone ?? "UTC",
        dateStyle: "medium",
        timeStyle: allDay ? undefined : "short",
      }).format(date);
      parts.push(`${due}${zone ? "" : " UTC"}`);
    }
  }
  return parts.filter(Boolean).join(" · ");
}

const EVENT_COPY = {
  ca: { title: "Nou esdeveniment", allDay: "Tot el dia" },
  es: { title: "Nuevo evento", allDay: "Todo el día" },
  en: { title: "New event", allDay: "All day" },
};

export function eventNotification(
  group: string,
  name: string,
  event: EventTimes,
  locale: string,
  timeZone?: string,
) {
  const language = normalizeLocale(locale);
  const copy = EVENT_COPY[language];
  const zone = event.allDay ? "UTC" : validZone(timeZone);
  const schedule = formatEventSchedule(
    event,
    language,
    copy.allDay,
    zone ?? "UTC",
  );
  return {
    title: `${copy.title} · ${group}`,
    body: `${name}\n${schedule}${!event.allDay && !zone ? " UTC" : ""}`,
  };
}

function validZone(timeZone?: string) {
  if (!timeZone) return undefined;
  try {
    return new Intl.DateTimeFormat("en", { timeZone }).resolvedOptions()
      .timeZone;
  } catch {
    return undefined;
  }
}
