declare module "nsh:rt" {
  export function element(tag: string): any;
  export function prop(node: any, name: string, value: any): void;
  export function bindProp(node: any, name: string, fn: () => any): void;
  export function append(parent: any, child: any): void;
  export function insert(parent: any, child: any): void;
  export function cond(when: () => boolean, render: () => any): any;
  export function text(value: string): any;
  export function component(fn: any, props: any): any;
  export function each(items: any, render: any, key?: any): any;
  export function list(props: any): any;
  export function setup(a: any, b: any, c: any, d: any, e: any): void;
  export function target(version: string): void;
}
