# Custom Color Palette

This project uses a custom color palette with a cohesive blue-gray theme.

## Color Palette

| Color Name  | Hex Code  | Usage                                 |
| ----------- | --------- | ------------------------------------- |
| Darkest     | `#0D1F23` | Primary backgrounds, deepest elements |
| Darker      | `#132E35` | Secondary backgrounds, sidebars       |
| Dark        | `#2D4A53` | Cards, panels, elevated surfaces      |
| Medium      | `#69818D` | Borders, dividers, muted text         |
| Light       | `#AFB3B7` | Primary text, foreground elements     |
| Medium-Dark | `#5A636A` | Subtle backgrounds, hover states      |

## Implementation

### CSS Variables

The colors are defined in `app/app.css` using both OKLCH color space and direct hex values:

```css
/* Custom Brand Color Palette */
--color-brand-darkest: #0d1f23;
--color-brand-darker: #132e35;
--color-brand-dark: #2d4a53;
--color-brand-medium: #69818d;
--color-brand-light: #afb3b7;
--color-brand-medium-dark: #5a636a;
```

### Direct Color Usage

All components now use the custom colors directly via hex values in Tailwind classes:

```tsx
// Using custom colors with hex values
<div className="bg-[#0D1F23] text-[#AFB3B7]">
  <button className="bg-[#2D4A53] hover:bg-[#5A636A]">Click me</button>
</div>
```

### Semantic Color Tokens

The palette is also mapped to semantic tokens for different UI elements:

- **Background**: `#0D1F23` (brand-darkest)
- **Foreground/Text**: `#AFB3B7` (brand-light)
- **Cards/Panels**: `#132E35` (brand-darker)
- **Borders**: `#69818D` (brand-medium)
- **Inputs**: `#2D4A53` (brand-dark)
- **Muted Elements**: `#5A636A` (brand-medium-dark)

## Color Scheme Features

✅ **Consistent Theme**: All colors work harmoniously together
✅ **Good Contrast**: Ensures text readability
✅ **Professional Look**: Blue-gray palette conveys trust and sophistication
✅ **Dark Mode Ready**: Designed for comfortable viewing in low-light environments

## Migration Notes

The following color mappings were applied:

| Old Color   | New Color | Usage                |
| ----------- | --------- | -------------------- |
| `gray-950`  | `#0D1F23` | Main background      |
| `gray-900`  | `#132E35` | Secondary background |
| `gray-800`  | `#2D4A53` | Cards, panels        |
| `gray-700`  | `#5A636A` | Elevated surfaces    |
| `gray-600`  | `#69818D` | Borders, muted       |
| White/Light | `#AFB3B7` | Text, foreground     |

All existing components have been configured to use this new palette through the CSS variable system.
