export default function VegMark({ isVeg, size = 'md' }: { isVeg: boolean; size?: 'sm' | 'md' }) {
  return (
    <span
      className={`veg-mark ${isVeg ? 'veg-mark--veg' : 'veg-mark--nonveg'} ${size === 'sm' ? 'veg-mark--sm' : ''}`}
      title={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      aria-label={isVeg ? 'Vegetarian' : 'Non-vegetarian'}
      role="img"
    >
      <span />
    </span>
  );
}
