import type { SourceFile } from './api';

export interface Example {
  id: string;
  title: string;
  files: SourceFile[];
}

export const EXAMPLES: Example[] = [
  {
    id: 'hello',
    title: 'Hello, world',
    files: [
      {
        name: 'Main.java',
        content: `// Joos programs start at Main.test(); its return value is the exit status.
public class Main {
    public Main() {}

    public static int test() {
        System.out.println("Hello from joosc!");

        int sum = 0;
        for (int i = 1; i <= 10; i = i + 1) {
            sum = sum + i;
        }
        System.out.println("1 + 2 + ... + 10 = " + sum);

        return 42; // try: echo $? after running
    }
}
`,
      },
    ],
  },
  {
    id: 'fibonacci',
    title: 'Fibonacci',
    files: [
      {
        name: 'Main.java',
        content: `public class Main {
    public Main() {}

    // Static calls must be qualified with the class name in Joos.
    public static int fib(int n) {
        if (n < 2) return n;
        return Main.fib(n - 1) + Main.fib(n - 2);
    }

    public static int test() {
        for (int i = 0; i <= 20; i = i + 1) {
            System.out.println("fib(" + i + ") = " + Main.fib(i));
        }
        return 0;
    }
}
`,
      },
    ],
  },
  {
    id: 'linked-list',
    title: 'Linked list',
    files: [
      {
        name: 'Main.java',
        content: `public class Main {
    public Main() {}

    public static int test() {
        Node list = null;
        for (int i = 1; i <= 5; i = i + 1) {
            list = new Node(i * i, list);
        }
        System.out.println("built:    " + Node.describe(list));
        list = Node.reverse(list);
        System.out.println("reversed: " + Node.describe(list));
        return 0;
    }
}
`,
      },
      {
        name: 'Node.java',
        content: `public class Node {
    public int value;
    public Node next;

    public Node(int value, Node next) {
        this.value = value;
        this.next = next;
    }

    public static Node reverse(Node head) {
        Node previous = null;
        while (head != null) {
            Node next = head.next;
            head.next = previous;
            previous = head;
            head = next;
        }
        return previous;
    }

    public static String describe(Node head) {
        String out = "";
        while (head != null) {
            out = out + head.value;
            if (head.next != null) out = out + " -> ";
            head = head.next;
        }
        return out;
    }
}
`,
      },
    ],
  },
  {
    id: 'interfaces',
    title: 'Interfaces',
    files: [
      {
        name: 'Main.java',
        content: `public class Main {
    public Main() {}

    // Parameters of interface type dispatch to whichever class implements them.
    public static String describe(Animal animal) {
        return animal.name() + " says " + animal.sound();
    }

    public static int test() {
        Animal dog = new Dog();
        Animal cat = new Cat();
        System.out.println(Main.describe(dog));
        System.out.println(Main.describe(cat));
        if (cat instanceof Animal) System.out.println("a Cat is an Animal");
        return 0;
    }
}
`,
      },
      {
        name: 'Animal.java',
        content: `public interface Animal {
    public String name();
    public String sound();
}
`,
      },
      {
        name: 'Dog.java',
        content: `public class Dog implements Animal {
    public Dog() {}
    public String name() { return "Dog"; }
    public String sound() { return "woof"; }
}
`,
      },
      {
        name: 'Cat.java',
        content: `public class Cat implements Animal {
    public Cat() {}
    public String name() { return "Cat"; }
    public String sound() { return "meow"; }
}
`,
      },
    ],
  },
  {
    id: 'exception',
    title: 'Runtime exception',
    files: [
      {
        name: 'Main.java',
        content: `// Joos has no try/catch: a runtime error calls __exception, which exits with 13.
public class Main {
    public Main() {}

    public static int test() {
        int[] numbers = new int[3];
        for (int i = 0; i <= numbers.length; i = i + 1) {
            System.out.println("writing numbers[" + i + "]");
            numbers[i] = i; // the last iteration is out of bounds
        }
        return 0;
    }
}
`,
      },
    ],
  },
];

export const DEFAULT_EXAMPLE = EXAMPLES[0];
