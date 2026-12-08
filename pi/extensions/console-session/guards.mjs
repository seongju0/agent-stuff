// Send-side guards. Start a fresh Pi process after changing imported .mjs helpers.

/** Heuristic, not a sandbox: reasons a command labelled "read" might change data
 * or reach outside the console. Any hit means the send still needs approval. */
const MUTATING = [
  [/\.(?:save|update|update_all|update_column|update_columns|update_attribute|update_attributes|destroy|destroy_all|destroy_by|delete|delete_all|delete_by|create|insert|insert_all|upsert|upsert_all|touch|touch_all|increment|decrement|toggle|find_or_create_by|first_or_create|restore|discard|import|reset_counters)\b!?/, "calls a record-changing method"],
  [/\bFlipper\s*\.\s*(?:enable|disable|add|remove|clear)/, "changes a feature flag"],
  [/\.(?:perform_now|perform_later|perform_async|deliver_now|deliver_later)\b|\bstart_workflow\b|\bsignal_workflow\b|\bTemporal\b/, "runs a job, mailer or workflow"],
  [/\b(?:Net::HTTP|HTTParty|Faraday|RestClient|Excon|URI\.open|open-uri)\b|\bCdpApi\b|\bIterable::|\bRudderstack/, "calls an outside service"],
  [/\b(?:exec_update|exec_insert|exec_delete)\b|\bconnection\.(?:truncate|drop_\w+|create_\w+|add_\w+|remove_\w+|rename_\w+|change_\w+)/, "changes the database schema or rows"],
  [/\b(?:execute|exec_query)\s*\(\s*(?:["'](?!\s*(?:select|with|show|explain|set\s+transaction\s+read\s+only)\b)|[^"'\s])/i, "runs SQL that is not a plain SELECT"],
  [/\b(?:system|exec|spawn|fork|popen)\s*[(\s]|%x[\[{(]|`|\bOpen3\b|\bFileUtils\b|\bFile\.(?:write|delete|rename|unlink|open|new)\b|\bIO\.(?:write|popen)\b|\bProcess\.kill\b/, "touches files or processes"],
  [/\b(?:send|public_send|__send__|instance_eval|class_eval|module_eval|instance_exec|eval|load|require|require_relative)\s*[(\s:'"]/, "runs dynamically chosen code"],
  [/\bRails\.cache\.(?:write|delete|clear|increment|decrement|fetch)\b|\bRake\b|\bActiveRecord::Migration\b|\b(?:exit|abort)!?\b/, "changes caches, runs tasks or exits"],
];
export const looksMutating = (command) => MUTATING.filter(([re]) => re.test(command)).map(([, why]) => why);

/** Adds the "labelled READ but ..." line to an approval body built by confirmText. */
export function withFlags(body, flags = []) {
  if (!flags.length) return body;
  const note = `Labelled READ, but it ${flags.join("; ")}. Check before approving.`;
  return /Model labels this:[^\n]*\n/.test(body) ? body.replace(/(Model labels this:[^\n]*\n)/, `$1${note}\n`) : `${note}\n${body}`;
}
