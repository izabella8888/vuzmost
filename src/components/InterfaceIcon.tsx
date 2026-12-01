const paths = {
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "m6 6 12 12M18 6 6 18",
  up: "M12 19V5m-6 6 6-6 6 6",
  compass: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM16 8l-2 6-6 2 2-6 6-2Z",
  university: "m3 9 9-5 9 5H3Zm2 11h14M4 17h16M7 10v7m5-7v7m5-7v7",
  graduation: "m2 10 10-5 10 5-10 5-10-5Zm4 2v5c3 3 9 3 12 0v-5m4-2v6",
};

export default function InterfaceIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
