insert into public.products_reference (
  canonical_name,
  category,
  default_storage_type,
  freshness_min_days,
  freshness_max_days,
  placement_notes
)
values
  (
    'spinach',
    'produce',
    'refrigerated',
    3,
    5,
    'Keep refrigerated and use quickly after purchase.'
  ),
  (
    'eggs',
    'dairy',
    'refrigerated',
    21,
    28,
    'Store refrigerated in original carton.'
  ),
  (
    'milk',
    'dairy',
    'refrigerated',
    5,
    7,
    'Keep refrigerated and use within a few days after opening.'
  ),
  (
    'bread',
    'bakery',
    'shelf',
    5,
    7,
    'Keep on shelf for short-term use; freeze for longer storage.'
  ),
  (
    'rice',
    'pantry',
    'shelf',
    90,
    180,
    'Store in a cool, dry shelf or pantry area.'
  )
on conflict do nothing;