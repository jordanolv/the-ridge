export const segmentClass = (selected: boolean) =>
  `rounded-xl text-sm font-semibold transition ${
    selected ? 'bg-white/12 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]' : 'text-white/55 hover:bg-white/5 hover:text-white'
  }`;
