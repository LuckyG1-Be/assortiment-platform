export const REQUEST_TYPES = [
  { key: 'NIEUW_ARTIKEL', label: 'Nieuw artikel' },
  { key: 'WIJZIGING_PRODUCTINFO', label: 'Wijziging productinformatie' },
  { key: 'OFFLINE_HALEN', label: 'Artikel offline halen' },
  { key: 'LABEL_WIJZIGEN', label: 'Label toevoegen/wijzigen' },
  { key: 'PACKSHOT_NIEUW', label: 'Nieuwe packshotafbeelding' },
  { key: 'REGIO_WIJZIGEN', label: 'Wijziging regio' },
  { key: 'TIJDELIJK_ASSORTIMENT', label: 'Tijdelijk assortiment' },
  { key: 'ANDERE', label: 'Andere aanvraag' },
] as const;

export const STATUS_COLUMNS = [
  { key: 'NIEUWE_AANVRAAG', label: 'Nieuwe aanvraag' },
  { key: 'INFORMATIE', label: 'Informatie' },
  { key: 'VRIJGEGEVEN_DONE', label: 'Vrijgegeven/Done' },
] as const;

export const SUBSTEP_OPTIONS: Record<string, string[]> = {
  PRODUCTINFO: ['Gevraagd aan MB', 'NL OK', 'In vertaling', 'FULL OK'],
  PACKSHOTS: ['In afwachting leverancier/Procurement', 'Naar stalendienst/BOA', 'In shoot BOA', 'OK, toegevoegd'],
  LABELS: ['TO DO', 'OK'],
  TAGS: ['TO DO', 'OK'],
  LIVEGANG: ['TO DO', 'OK'],
};
